import { change, reports, pdfBytes } from './research/reports'
import { adoption } from './research/adoption'
import { desk, browse as newsBrowse, operate } from './news/desk'
import { checkSubmission } from './assistant/work'
import { dashboard, owner, client } from './assistant/access'
import { clientContract, Operation, operations } from './assistant/contracts'
import { ApiExcludeController } from '@nestjs/swagger'
import { HttpCode } from '@nestjs/common'
import { home } from './home'
import { dataset } from './planning/portfolio'
import { command as planCommand, snapshot } from './planning/roadmaps'
import { rows, levelNames } from './planning/model'
import { search } from './discovery'
import { workspaceSearch } from './workspace-search'
import 'reflect-metadata'
import { load, command, download } from './content'
import { NestExpressApplication } from '@nestjs/platform-express'
import { Query, StreamableFile } from '@nestjs/common'
import { catalog, scoped, check, Input } from './library'
import {
  Module,
  Controller,
  Get,
  Post,
  Param,
  Req,
  Res,
  Body,
  ParseUUIDPipe,
  HttpException,
  ForbiddenException,
  UnauthorizedException,
  Inject,
  ServiceUnavailableException,
} from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { ApiBody, ApiCookieAuth, SwaggerModule, DocumentBuilder } from '@nestjs/swagger'
import { randomBytes } from 'node:crypto'
import type { Request, Response } from 'express'
import helmet from 'helmet'
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { and, eq, gt, isNull, sql } from 'drizzle-orm'
import { owners, sessions, workspaces } from './schema'
import { digest, matches } from './password'

const cookieName = 'argus_sid'
const cookieOptions = { path: '/api', httpOnly: true, sameSite: 'strict' as const }
const lifetime = 12 * 3600 * 1000
type Config = { pool: Pool; origin: string; checkStorage: () => Promise<unknown> }
function token(req: Request) {
  const raw = req.headers.cookie
    ?.split(';')
    .map((p) => p.trim())
    .find((s) => s.startsWith(cookieName + '='))
    ?.slice(cookieName.length + 1)
  if (!raw || !/^[a-f0-9]{64}$/.test(raw)) throw new UnauthorizedException()
  return digest(raw)
}
@ApiCookieAuth(cookieName)
@Controller('api')
class AppController {
  private db
  private attempts: number[] = []
  constructor(@Inject('CONFIG') private readonly config: Config) {
    this.db = drizzle(config.pool)
  }
  private async active(req: Request) {
    const [s] = await this.db
      .select({
        id: sessions.id,
        ownerId: sessions.ownerId,
        expiresAt: sessions.expiresAt,
        workspaceId: workspaces.id,
        name: owners.displayName,
      })
      .from(sessions)
      .innerJoin(owners, eq(owners.id, sessions.ownerId))
      .innerJoin(workspaces, eq(workspaces.ownerId, owners.id))
      .where(
        and(
          eq(sessions.tokenDigest, token(req)),
          gt(sessions.expiresAt, sql`statement_timestamp()`),
          isNull(sessions.revokedAt)
        )
      )
    if (!s) throw new UnauthorizedException()
    return s
  }
  @Get('health')
  async health() {
    try {
      await Promise.all([this.config.pool.query('select 1'), this.config.checkStorage()])
      return { status: 'ok' }
    } catch {
      throw new ServiceUnavailableException('Local storage unavailable')
    }
  }
  @Post('login')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['login', 'password'],
      properties: { login: { type: 'string' }, password: { type: 'string', format: 'password' } },
    },
  })
  async signIn(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    this.attempts = this.attempts.filter((t) => Date.now() - t < 60000)
    if (this.attempts.length >= 10) throw new HttpException('Try again in a minute', 429)
    this.attempts.push(Date.now())
    const { login, password } = (body ?? {}) as { login?: unknown; password?: unknown }
    if (
      typeof login !== 'string' ||
      typeof password !== 'string' ||
      login.length > 100 ||
      !password ||
      password.length > 256
    )
      throw new UnauthorizedException()
    const [user] = await this.db
      .select()
      .from(owners)
      .where(eq(owners.login, login.toLowerCase().trim()))
    const ok = await matches(password, user?.passwordDigest ?? '0'.repeat(32) + ':' + '0'.repeat(128))
    if (!ok || !user) throw new UnauthorizedException()
    this.attempts = []
    const value = randomBytes(32).toString('hex')
    await this.db.insert(sessions).values({
      ownerId: user.id,
      tokenDigest: digest(value),
      expiresAt: sql`statement_timestamp() + ${lifetime} * interval '1 millisecond'`,
    })
    res.cookie(cookieName, value, { ...cookieOptions, maxAge: lifetime })
    return { signedIn: true }
  }
  @Get('session')
  async current(@Req() req: Request) {
    const { name, expiresAt, workspaceId } = await this.active(req)
    return { name, expiresAt, workspaceId }
  }
  @Get('workspaces/:id')
  async workspace(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    const auth = await this.active(req)
    const [space] = await this.db
      .select({ id: workspaces.id, name: workspaces.name })
      .from(workspaces)
      .where(and(eq(workspaces.id, id), eq(workspaces.ownerId, auth.ownerId)))
    if (!space) throw new ForbiddenException()
    return space
  }
  @Get('assistant')
  async assistant(@Req() req: Request) {
    return scoped(this.config.pool, await this.active(req), false, dashboard)
  }
  @Post('assistant/:action')
  async manage(@Req() req: Request, @Param('action') action: string, @Body() body: Input) {
    return scoped(this.config.pool, await this.active(req), action !== 'read', (s) =>
      owner(s, action, body)
    )
  }
  @Post('research/:op')
  @HttpCode(200)
  async research(@Req() req: Request, @Param('op') op: string, @Body() b: Input) {
    const actor = await this.active(req)
    if (op === 'list') return scoped(this.config.pool, actor, false, (s) => reports(s, b))
    if (op === 'preview' || op === 'inventory' || op === 'import' || op === 'undo')
      return scoped(this.config.pool, actor, op === 'import' || op === 'undo', (s) => adoption(s, op, b))
    return scoped(this.config.pool, actor, true, (s) => change(s, op, b, this.config.origin))
  }
  @Get('research/:report/:seq/pdf')
  async report(@Req() req: Request, @Param('report') id: string, @Param('seq') seq: string) {
    const bytes = await scoped(this.config.pool, await this.active(req), false, (s) =>
      pdfBytes(s, id, seq)
    )
    return new StreamableFile(bytes, {
      type: 'application/pdf',
      length: bytes.length,
      disposition: 'attachment; filename="research-v' + seq + '.pdf"',
    })
  }
  @Get('news')
  async newsletters(@Req() req: Request) {
    return scoped(this.config.pool, await this.active(req), false, desk)
  }
  @Post('news/:op')
  @HttpCode(200)
  async newsletter(@Req() req: Request, @Param('op') op: string, @Body() b: Input) {
    const actor = await this.active(req)
    if (op === 'browse') return scoped(this.config.pool, actor, false, (s) => newsBrowse(s, b))
    return operate(this.config.pool, actor, op, b)
  }
  @Get('home')
  async home(@Req() req: Request) {
    return scoped(this.config.pool, await this.active(req), false, home)
  }
  @Get('planning')
  async planning(@Req() req: Request) {
    return scoped(this.config.pool, await this.active(req), false, dataset)
  }
  @Get('planning/views')
  async views(@Req() req: Request, @Query() filters: Record<string, string>) {
    return scoped(this.config.pool, await this.active(req), false, async (s) => {
      const data = await dataset(s)
      check(
        Object.values(filters).every((v) => typeof v === 'string' && v.length <= 500) &&
          (!filters.level || levelNames.includes(filters.level)),
        'Invalid planning query'
      )
      if (filters.project)
        await s.one('select id from projects where workspace=$1 and id=$2', filters.project)
      if (filters.road)
        await s.one(
          'select id from roadmaps where workspace=$1 and id=$2 and ($3::uuid is null or project=$3)',
          filters.road,
          filters.project || null
        )
      return rows(data, filters)
    })
  }
  @Get('planning/export/:id')
  async planningExport(
    @Req() req: Request,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response
  ) {
    const result = await scoped(this.config.pool, await this.active(req), false, (s) => snapshot(s, id))
    res.set('Content-Disposition', 'attachment; filename="argus-roadmap-' + id + '.json"')
    return result
  }
  @Post('planning/:op')
  async planChange(@Req() req: Request, @Param('op') op: string, @Body() b: Input) {
    check(b && typeof b === 'object' && !Array.isArray(b))
    return scoped(this.config.pool, await this.active(req), true, async (s) => {
      if (op === 'approve') await checkSubmission(s, 'roadmap', b.proposal)
      return planCommand(s, op, b)
    })
  }
  @Get('library')
  async catalog(@Req() req: Request) {
    return scoped(this.config.pool, await this.active(req), false, catalog)
  }
  @Get('workspace-search')
  async findWorkspace(@Req() req: Request, @Query() q: Input) {
    return scoped(this.config.pool, await this.active(req), false, (s) => workspaceSearch(s, q))
  }
  @Get('library/search')
  async search(@Req() req: Request, @Query() q: Input) {
    return scoped(this.config.pool, await this.active(req), false, (s) => search(s, q))
  }
  @Get('library/doc/:id')
  async load(@Req() req: Request, @Param('id') id: string, @Query('rev') rev?: string) {
    return scoped(this.config.pool, await this.active(req), false, (s) => load(s, id, rev))
  }
  @Get('library/files/:id')
  async file(@Req() req: Request, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const { f, bytes } = await scoped(this.config.pool, await this.active(req), false, (s) =>
      download(s, id)
    )
    res.set('Content-Security-Policy', "default-src 'none'; sandbox")
    return new StreamableFile(bytes, {
      type: f.mime,
      length: f.size,
      disposition:
        (f.mime === 'application/pdf' ? 'attachment' : 'inline') +
        "; filename*=UTF-8''" +
        encodeURIComponent(f.name),
    })
  }
  @Post('library/:op')
  async command(@Req() req: Request, @Param('op') op: string, @Body() b: Input) {
    check(b && typeof b === 'object' && !Array.isArray(b))
    return scoped(this.config.pool, await this.active(req), true, async (s) => {
      if (['approve', 'publish', 'propose', 'rebase'].includes(op) && b.draft)
        await checkSubmission(s, 'draft', b.draft)
      return command(s, op, b)
    })
  }
  @Post('logout')
  async signOut(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(eq(sessions.tokenDigest, token(req)))
    res.clearCookie(cookieName, cookieOptions)
    return { signedIn: false }
  }
  @Post('sessions/revoke-all')
  async revokeAll(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const user = await this.active(req)
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.ownerId, user.ownerId), isNull(sessions.revokedAt)))
    res.clearCookie(cookieName, cookieOptions)
    return { signedIn: false }
  }
}
@ApiExcludeController()
@Controller('api/client')
class ClientController {
  constructor(@Inject('CONFIG') private readonly config: Config) {}
  @Post(':op')
  @HttpCode(200)
  invoke(@Req() req: Request, @Param('op') op: Operation, @Body() body: Input) {
    check(Object.hasOwn(operations, op))
    return client(this.config.pool, req.headers.authorization, op, body)
  }
  @Get('file/:document/:version/:file')
  file(@Req() req: Request, @Param() p: Input) {
    return client(this.config.pool, req.headers.authorization, 'download', {
      ...p,
      version: Number(p.version),
    })
  }
  @Get('passage/:document/:version/:anchor')
  passage(@Req() req: Request, @Param() p: Input) {
    return client(this.config.pool, req.headers.authorization, 'cite', {
      ...p,
      version: Number(p.version),
    })
  }
}
@Module({})
class AppModule {}
export async function buildApp(config: Config) {
  const app = await NestFactory.create<NestExpressApplication>(
    {
      module: AppModule,
      controllers: [AppController, ClientController],
      providers: [{ provide: 'CONFIG', useValue: config }],
    },
    { logger: ['error', 'warn'] }
  )
  app.use(helmet({ strictTransportSecurity: false }))
  app.use((req: Request, res: Response, next: () => void) => {
    res.set('Cache-Control', 'no-store')
    const localClient =
      req.path.startsWith('/api/client/') &&
      !req.headers.origin &&
      !!req.headers.authorization &&
      !req.headers.cookie
    if (
      req.method !== 'GET' &&
      ((!localClient && req.headers.origin !== config.origin) || !req.is('application/json'))
    ) {
      res.status(403).json({ message: 'Origin or content type rejected' })
      return
    }
    next()
  })
  app.useBodyParser('json', { limit: '13mb' })
  const doc = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Argus Librarian')
      .setVersion('0.6.0-rc.1')
      .addBearerAuth({ type: 'http', scheme: 'bearer' }, 'client')
      .addCookieAuth(cookieName, { type: 'apiKey', in: 'cookie', name: cookieName }, cookieName)
      .build()
  )
  clientContract(doc)
  app
    .getHttpAdapter()
    .getInstance()
    .get('/api/openapi.json', (_req: Request, res: Response) => res.json(doc))
  await app.init()
  return app
}
