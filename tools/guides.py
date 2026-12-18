"""Extract local reading editions from the project's saved wiki pages."""
import html, json, re
from pathlib import Path
def read(name):
    return json.loads(Path('data',name+'.json').read_text())
def clean(text):
    return ' '.join(html.unescape(re.sub('<[^>]+>', ' ', text)).split())
pages = []
def add(group,title,body,href,region=''):
    pages.append(dict(group=group,title=title,body=body,href=href,region=region))
sections = re.split(r'<h[234][^>]*>',Path('raw/Game_Progress_Route.html').read_text())
for section in sections[5:33]:
    heading,content = re.split('</h[234]>',section,1)
    body=[clean(x) for x in re.findall(r'<(?:li|p)\b[^>]*>(.*?)</(?:li|p)>',content,re.S)]
    add('Progress',clean(heading),[x for x in body if x],'/Game_Progress_Route')
f=read('route-fextra')
for s in f[:379]+f[403:404]+f[409:]+f[379:403]:
    if s['text']:
        add('Walkthrough',s['title'],s['text'],'/Walkthrough' if s['game']=='base' else '/Shadow_of_the_Erdtree_Walkthrough',s['region'])
for p in sorted(read('places').values(),key=lambda p:p['title']):
    add('Places',p['title'],p['walk']+p['notes'],p['href'],p['region'])
Path('app/data/guides.json').write_text(json.dumps(pages,ensure_ascii=False,separators=(',',':')))
print(len(pages),[(p['title'],len(p['body'])) for p in pages[:28]])
