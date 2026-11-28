"""Verify public CSP placement and inline script integrity without trusting HTML input."""
from pathlib import Path
from html.parser import HTMLParser
import hashlib
import base64

class SecurityParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.policy = None
        self.inline = None
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        assert not any(key.startswith('on') for key in attrs), 'Inline event handler'
        if tag == 'meta' and attrs.get('http-equiv', '').lower() == 'content-security-policy':
            self.policy = attrs['content']
        if tag == 'script':
            assert self.policy, 'CSP must precede scripts'
            if 'src' not in attrs:
                self.inline = ''
    def handle_data(self, data):
        if self.inline is not None:
            self.inline += data
    def handle_endtag(self, tag):
        if tag == 'script' and self.inline is not None:
            digest = base64.b64encode(hashlib.sha256(self.inline.encode()).digest()).decode()
            assert "'sha256-" + digest + "'" in self.policy, 'Inline script hash missing or stale'
            self.inline = None

files = list(Path('.').glob('*.html'))
for path in files:
    parser = SecurityParser()
    parser.feed(path.read_text())
    assert parser.policy, f'{path}: missing CSP'
    script_policy = next(part for part in parser.policy.split(';') if part.strip().startswith('script-src'))
    assert 'unsafe-inline' not in script_policy and 'unsafe-eval' not in script_policy
    for required in ["object-src 'none'", "base-uri 'none'"]:
        assert required in parser.policy
print(f'PASS: {len(files)} public HTML documents restrict scripts, objects and base URLs; inline hashes match.')
