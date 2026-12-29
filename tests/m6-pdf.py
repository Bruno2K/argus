"""Inspect the rendered synthetic reports from tests/m6.cjs with PyMuPDF."""
import sys
from pathlib import Path
import fitz

root = Path(sys.argv[1])
for name in ("approved", "long"):
    doc = fitz.open(root / (name + ".pdf"))
    texts = []
    links = []
    for index, page in enumerate(doc):
        text = page.get_text()
        texts.append(text)
        links.extend(link.get("uri", "") for link in page.get_links())
        assert f"{index+1} of {len(doc)}" in text
        assert "PRIVATE RESEARCH" in text and "\ufffd" not in text
        for x0, y0, x1, y1, *_ in page.get_text("blocks"):
            assert 0 <= x0 < x1 <= page.rect.width and 0 <= y0 < y1 <= page.rect.height
            assert y1 < 55 or y0 > 790 or (y0 >= 55 and y1 < 790)
        page.get_pixmap(matrix=fitz.Matrix(1, 1)).save(root / f"{name}-{index}.png")
    joined = " ".join(texts)
    assert all(t in joined for t in ("Claim", "Conflicting evidence", "Limitations", "Conclusion"))
    assert any("#/documents?doc=" in u and "&rev=1&anchor=" in u for u in links)
    assert any("#/newsletters?tab=story&id=" in u for u in links)
    assert "https://example.org/sdlc" in links
    if name == "long":
        assert len(doc) > 1 and joined.count("Trial ") == 22
        assert "New conclusion" in joined
    else:
        assert len(doc) == 1 and "Measure before adopting" in joined
        assert "New conclusion" not in joined
    print(name, len(doc), "pages rendered,", len(links), "links checked")
