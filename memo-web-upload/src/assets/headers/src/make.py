# Letterheads, design B (gradient wave). Run in this folder with the IBM Plex Sans Thai woff2 files beside it:
#   python make.py B 4 .   -> B_<company>.png at 3132x248, saved as ../<company>.jpg
import asyncio, sys, os
from playwright.async_api import async_playwright
FONT = """
@font-face{font-family:Plex;src:url(ibm-plex-sans-thai-thai-400-normal.woff2);font-weight:400;unicode-range:U+0E00-0E7F}
@font-face{font-family:Plex;src:url(ibm-plex-sans-thai-latin-400-normal.woff2);font-weight:400}
@font-face{font-family:Plex;src:url(ibm-plex-sans-thai-thai-600-normal.woff2);font-weight:600;unicode-range:U+0E00-0E7F}
@font-face{font-family:Plex;src:url(ibm-plex-sans-thai-latin-600-normal.woff2);font-weight:600}
html,body{margin:0;background:transparent}
.b{position:relative;width:783px;height:62px;overflow:hidden;background:#fff;font-family:Plex,sans-serif}
.logo{position:absolute;display:block}
.ct{position:absolute;right:22px;top:50%;transform:translateY(-50%);text-align:right;font-size:8.2px;line-height:1.55;white-space:nowrap}
.ct b{font-weight:600}
"""
# company: logo, logo height, logo top, colors (c1 deep, c2 bright, acc accent, tint), contact lines
C = {
 'ascg': dict(logo='ascg.png', h=36, c1='#1E3A8A', c2='#2563EB', acc='#F59E0B', tint='#EFF4FF',
   name='ASC Group', l1='25 อาคารกรุงเทพประกันภัย ชั้น 18 ยูนิต 7 ถนนสาทรใต้', l2='แขวงทุ่งมหาเมฆ เขตสาทร กรุงเทพฯ 10120', l3='โทร 02 679 1940-3, 02 677 4072-3', web='www.ascg.co.th'),
 'asc': dict(logo='asc.png', h=46, c1='#0A2659', c2='#13428F', acc='#4F8FE0', tint='#EEF6FF',
   name='Advanced Systems Consulting Co., Ltd.', l1='25 อาคารกรุงเทพประกันภัย ชั้น 25 ถนนสาทรใต้', l2='แขวงทุ่งมหาเมฆ เขตสาทร กรุงเทพฯ 10120', l3='โทร 02 679 1940-3', web='www.grpasc.com',
   extra='<div class="t1">Advanced Systems Consulting</div><div class="t2">Next-Gen IT Outsource</div>'),
 'ais': dict(logo='ais.png', h=30, c1='#A01218', c2='#D4202A', acc='#3A3A3F', tint='#FFF1F1',
   name='Advanced iService Co., Ltd.', l1='อาคารกรุงเทพประกันภัย ชั้น 20 ถนนสาทรใต้', l2='แขวงทุ่งมหาเมฆ เขตสาทร กรุงเทพฯ 10120', l3='โทร 065 715 2474', web='www.advancedis.co.th'),
 'apns': dict(logo='apns.png', h=34, c1='#252A6E', c2='#3A41A0', acc='#7AB648', tint='#F0F2FB',
   name='Advanced Personnel and Solutions Co., Ltd.', l1='25 อาคารกรุงเทพประกันภัย ชั้น 25 ถนนสาทรใต้', l2='แขวงทุ่งมหาเมฆ เขตสาทร กรุงเทพฯ 10120', l3='โทร 02 679 1940 ต่อ 612 · saleapns@apns.co.th', web='www.apns.co.th'),
 'aac': dict(logo='aac.png', h=40, c1='#C2620A', c2='#EA8A12', acc='#FBD38D', tint='#FFF7EB',
   name='Advanced Administration Co., Ltd.', l1='25 อาคารกรุงเทพประกันภัย ชั้น 19 ถนนสาทรใต้', l2='แขวงทุ่งมหาเมฆ เขตสาทร กรุงเทพฯ 10120', l3='โทร 063 535 0710', web='www.advadmin.co.th'),
 't1j': dict(logo='t1j.png', h=44, c1='#5B32D6', c2='#9B7BFF', acc='#C9B8FF', tint='#F5F1FF',
   name='The1Jobs Co., Ltd.', l1='', l2='เขตสาทร กรุงเทพมหานคร', l3='โทร 02 679 1940-3, 02 677 4072-3', web='www.the1jobs.com',
   extra='<div class="t2" style="left:172px;top:24px;line-height:1.45">ค้นพบงานมากกว่าที่คุณมองหา<br>ด้วย AI Job Matching</div>'),
}
def ct(d, cls=''):
    return f'<div class="ct {cls}"><b class="nm">{d["name"]}</b><br>{d["l1"] + "<br>" if d["l1"] else ""}{d["l2"]}<br>{d["l3"]} · <span class="w">{d["web"]}</span></div>'
COMMON = lambda d: f""".logo{{left:24px;top:{(62-d['h'])/2:.1f}px;height:{d['h']}px}}
.t1{{position:absolute;left:80px;top:17px;font:600 15px/1 Plex;color:{d['c1']}}}
.t2{{position:absolute;left:80px;top:37px;font-size:8px;color:#667085;white-space:nowrap}}"""
# A · Minimal line: white, grey contact, brand gradient line at the bottom
def A(d): return (f"""{COMMON(d)}
.ct{{color:#475467;right:24px}}.ct .nm{{color:{d['c1']}}}.ct .w{{color:{d['c1']};font-weight:600}}
.vl{{position:absolute;right:250px;top:12px;width:1px;height:38px;background:#E4E7EC}}
.bar{{position:absolute;left:0;right:0;bottom:0;height:4px;background:linear-gradient(90deg,{d['c1']} 0%,{d['c2']} 70%,{d['acc']} 100%)}}""",
 f"""<img class="logo" src="{d['logo']}">{d.get('extra','')}<div class="bar"></div>{ct(d)}""")
# B · Gradient wave: right panel with a soft curve and faint rings
def B(d): return (f"""{COMMON(d)}
.p{{position:absolute;right:0;top:0;width:330px;height:62px;background:linear-gradient(120deg,{d['c1']} 0%,{d['c2']} 100%);clip-path:path('M70 0 H330 V62 H0 C40 62 30 0 70 0 Z')}}
.p2{{position:absolute;right:0;top:0;width:344px;height:62px;background:{d['acc']};opacity:.55;clip-path:path('M70 0 H344 V62 H0 C40 62 30 0 70 0 Z')}}
.r1,.r2{{position:absolute;border-radius:50%;border:1px solid rgba(255,255,255,.18)}}
.r1{{right:-30px;top:-50px;width:120px;height:120px}}.r2{{right:40px;top:28px;width:70px;height:70px}}
.ct{{color:rgba(255,255,255,.88)}}.ct .nm,.ct .w{{color:#fff;font-weight:600}}
.bar{{position:absolute;left:0;bottom:0;width:470px;height:2px;background:linear-gradient(90deg,{d['c1']},{d['c2']})}}""",
 f"""<div class="p2"></div><div class="p"></div><div class="r1"></div><div class="r2"></div><img class="logo" src="{d['logo']}">{d.get('extra','')}<div class="bar"></div>{ct(d)}""")
# C · Soft tint: light brand tint background, diagonal brand stripes at the edge, dark contact text
def C_(d): return (f"""{COMMON(d)}
.b{{background:linear-gradient(90deg,#fff 0%,#fff 45%,{d['tint']} 100%)}}
.s1{{position:absolute;right:0;top:0;width:34px;height:62px;background:linear-gradient(180deg,{d['c2']},{d['c1']});clip-path:polygon(18px 0,100% 0,100% 100%,0 100%)}}
.s2{{position:absolute;right:30px;top:0;width:22px;height:62px;background:{d['acc']};clip-path:polygon(18px 0,22px 0,4px 100%,0 100%)}}
.ct{{right:62px;color:#475467}}.ct .nm{{color:{d['c1']}}}.ct .w{{color:{d['c1']};font-weight:600}}
.bar{{position:absolute;left:24px;bottom:0;width:60px;height:3px;border-radius:2px 2px 0 0;background:{d['c2']}}}""",
 f"""<div class="s2"></div><div class="s1"></div><img class="logo" src="{d['logo']}">{d.get('extra','')}<div class="bar"></div>{ct(d)}""")
CON = {'A': A, 'B': B, 'C': C_}
async def main(which, scale, outdir):
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(device_scale_factor=scale, viewport={'width': 900, 'height': 200})
        for cn in which:
            for k, d in C.items():
                if k == 'ascg': continue
                css, html = CON[cn](d)
                fn = f'{cn}_{k}.html'
                open(fn, 'w').write(f'<!DOCTYPE html><html><head><meta charset="utf-8"><style>{FONT}{css}</style></head><body><div class="b" id="b">{html}</div></body></html>')
                await pg.goto(f'file://{os.getcwd()}/{fn}'); await pg.evaluate('document.fonts.ready'); await pg.wait_for_timeout(150)
                await pg.locator('#b').screenshot(path=f'{outdir}/{cn}_{k}.png')
        await b.close()
asyncio.run(main(sys.argv[1], float(sys.argv[2]), sys.argv[3]))
