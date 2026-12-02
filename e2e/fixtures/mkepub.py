import zipfile
lorem = ("The quick brown fox jumps over the lazy dog while the reader keeps turning pages. " * 40)
chapters = []
for i in range(1, 4):
    paras = "".join(f"<p>Chapter {i}, paragraph {j}. {lorem}</p>" for j in range(1, 6))
    chapters.append((f"ch{i}.xhtml", f"Chapter {i}", f"<h1>Chapter {i}</h1>{paras}"))

def xhtml(title, body):
    return f'<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>{title}</title></head><body>{body}</body></html>'

with zipfile.ZipFile("book.epub", "w") as z:
    z.writestr(zipfile.ZipInfo("mimetype"), "application/epub+zip", compress_type=zipfile.ZIP_STORED)  # first, uncompressed
    z.writestr("META-INF/container.xml", '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>', compress_type=zipfile.ZIP_DEFLATED)
    manifest = "".join(f'<item id="c{i}" href="{n}" media-type="application/xhtml+xml"/>' for i, (n, _, _) in enumerate(chapters, 1))
    spine = "".join(f'<itemref idref="c{i}"/>' for i in range(1, len(chapters) + 1))
    z.writestr("OEBPS/content.opf", f'<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">test-epub</dc:identifier><dc:title>Test EPUB</dc:title><dc:language>en</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>{manifest}</manifest><spine>{spine}</spine></package>', compress_type=zipfile.ZIP_DEFLATED)
    toc = "".join(f'<li><a href="{n}">{t}</a></li>' for n, t, _ in chapters)
    z.writestr("OEBPS/nav.xhtml", f'<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Nav</title></head><body><nav epub:type="toc"><ol>{toc}</ol></nav></body></html>', compress_type=zipfile.ZIP_DEFLATED)
    for n, t, body in chapters:
        z.writestr(f"OEBPS/{n}", xhtml(t, body), compress_type=zipfile.ZIP_DEFLATED)
print("epub written")
