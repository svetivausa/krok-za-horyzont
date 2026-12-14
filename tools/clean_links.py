#!/usr/bin/env python3
"""Internal links without .html: "metodychka-b.html" -> "metodychka-b", "index.html" -> "/".

Google treats /page.html and /page as duplicates, so the site uses only the clean form
(vercel.json has cleanUrls: true, which redirects any *.html address to the clean one).

  python3 tools/clean_links.py           rewrite all pages in place
  from clean_links import clean_links    used by the en_common / build_en_index builds
"""
import re, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SKIP = {'google24c87ba7967483da.html'}

# a path right after a quote, "(" or "=" and ending in .html before a quote, ? or #
_LINK = re.compile(r'''(?<=["'(=])(/?(?:en/)?)([a-z0-9-]+)\.html(?=[?#"'])''')


def _exists(prefix, name):
    return any((ROOT / d / f'{name}.html').exists() for d in ('', 'en'))


def clean_links(text):
    def sub(m):
        prefix, name = m.group(1), m.group(2)
        if not _exists(prefix, name):
            return m.group(0)
        if name == 'index':
            return '/en/' if prefix.endswith('en/') else '/'
        return prefix + name
    text = _LINK.sub(sub, text)
    # result pages are built in JS: 'result-' + type + '.html?name='
    return text.replace("+ type + '.html?name='", "+ type + '?name='")


if __name__ == '__main__':
    files = [p for p in [*ROOT.glob('*.html'), *ROOT.glob('en/*.html'), *ROOT.glob('tools/en_src/*.html')]
             if p.name not in SKIP]
    for p in sorted(files):
        old = p.read_text(encoding='utf-8')
        new = clean_links(old)
        if new != old:
            p.write_text(new, encoding='utf-8')
            print('cleaned', p.relative_to(ROOT))
