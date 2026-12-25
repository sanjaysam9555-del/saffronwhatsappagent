import base64, pathlib
d = pathlib.Path(__file__).parent
cg = next(d.glob("fontsource-cormorant-garamond-*/files"))
jo = next(d.glob("fontsource-jost-*/files"))
def b64(p): return base64.b64encode(pathlib.Path(p).read_bytes()).decode()
def face(fam, path, w, style="normal"):
    return f"@font-face{{font-family:'{fam}';src:url(data:font/woff2;base64,{b64(path)}) format('woff2');font-weight:{w};font-style:{style};}}"
fonts = "".join([
    face("Cormorant", cg / "cormorant-garamond-latin-500-normal.woff2", 500),
    face("Cormorant", cg / "cormorant-garamond-latin-600-normal.woff2", 600),
    face("Cormorant", cg / "cormorant-garamond-latin-700-normal.woff2", 700),
    face("Cormorant", cg / "cormorant-garamond-latin-500-italic.woff2", 500, "italic"),
    face("Jost", jo / "jost-latin-400-normal.woff2", 400),
    face("Jost", jo / "jost-latin-500-normal.woff2", 500),
    face("Jost", jo / "jost-latin-600-normal.woff2", 600),
])
logo = b64("design/saffron-logo.jpg")  # Saffron_Logo_copy.jpg, background #98291E

# Every line below is from lib/facts.mjs (inclusionsAnswer, priceAnswer, CALL purpose, contact). Nothing invented.
cols = [("Wedding Day", "Coordination", "1 lakh", ""), ("Partial", "Planning", "2 lakh", "Venue hunt to wedding day"), ("Full Wedding", "Planning", "3.5 lakh", "All 7 stages")]
bands = [
    ("Included in every option", (1, 1, 1), [
        "Final vendor confirmations, every function",
        "A day-of run sheet and master timeline",
        "An on-ground team of 4, setup to teardown",
        "A contract sanity-check before final payments",
    ]),
    ("Added with Partial Planning", (0, 1, 1), [
        "Vendor shortlisting and vetting, every category",
        "Contract negotiation before signing",
        "Budget tracking from the point of engagement",
    ]),
    ("Added with Full Wedding Planning", (0, 0, 1), [
        "Budget architecture from day one",
        "A single point of contact for the full timeline",
        "Venue sourcing, shortlisting and negotiation",
        "Design direction across every function",
    ]),
]
TICK = '<svg viewBox="0 0 24 24" width="28" height="28"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M7 12.5l3.2 3.2L17.2 8.8" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'

def heads():
    out = '<div class="hrow"><div class="hlabel">What you receive</div>'
    for i, (a, b, price, tag) in enumerate(cols):
        out += f'<div class="hcol c{i}"><div class="nm">{a}<br>{b}</div><div class="pr"><span class="fr">from</span><span class="r">&#8377;</span>{price}</div>' + (f'<div class="tg">{tag}</div>' if tag else '<div class="tg">&nbsp;</div>') + '</div>'
    return out + '</div>'

def body():
    out = ""
    for title, has, rows in bands:
        out += f'<div class="band"><span>{title}</span></div>'
        for r in rows:
            out += f'<div class="row"><div class="lab">{r}</div>'
            for i, h in enumerate(has):
                out += f'<div class="cell c{i}">' + (f'<span class="tk">{TICK}</span>' if h else '<span class="no"></span>') + '</div>'
            out += '</div>'
    return out

html = f"""<!doctype html><html><head><meta charset="utf-8"><style>
{fonts}
:root{{--terra:#98291E;--terra2:#9F3822;--cream:#F5F0E8;--champ:#D9B88C;--char:#3A3530;--gold:#D4A94E;--sage:#DFC5BF;--muted:#7c7067}}
*{{box-sizing:border-box;margin:0;padding:0;font-variant-numeric:lining-nums}}
body{{width:1080px;background:var(--cream);font-family:'Jost',sans-serif;color:var(--char);letter-spacing:.01em}}
header{{background:var(--terra);color:var(--cream);text-align:center;padding:30px 64px 30px;position:relative}}
header .frame{{position:absolute;inset:16px;border:1.5px solid rgba(217,184,140,.5);border-radius:4px}}
header img{{width:250px;display:block;margin:0 auto}}
header .co{{font-size:17px;letter-spacing:.5em;color:var(--champ);margin-top:-4px;padding-left:.5em}}
header .rule{{width:48px;height:2px;background:var(--champ);margin:16px auto 14px}}
header h1{{font-family:'Cormorant';font-weight:500;font-size:48px;letter-spacing:-.02em;line-height:1}}
header .sub{{font-size:23px;color:#F1DFC9;margin-top:8px}}
.wrap{{padding:24px 40px 0}}
.table{{background:#fff;border-radius:8px;box-shadow:0 4px 6px rgba(0,0,0,.07);overflow:hidden;position:relative}}
/* the Full column is tinted all the way down */
.table:before{{content:"";position:absolute;top:0;bottom:0;right:0;width:158px;background:#FBF1EC;z-index:0}}
.hrow,.row{{display:grid;grid-template-columns:1fr 158px 158px 158px;position:relative;z-index:1}}
.hlabel{{align-self:end;padding:0 0 18px 28px;font-family:'Cormorant';font-style:italic;font-weight:500;font-size:28px;color:var(--muted)}}
.hcol{{text-align:center;padding:18px 6px 12px;border-left:1px solid #EFE6DA}}
.hcol.c2{{background:var(--terra2);color:var(--cream);border-left:none}}
.nm{{font-family:'Cormorant';font-weight:700;font-size:28px;line-height:1.02;letter-spacing:-.01em}}
.pr{{font-family:'Cormorant';font-weight:700;font-size:36px;color:var(--terra2);margin-top:10px;line-height:1}}
.c2 .pr{{color:#fff}}
.pr .fr{{display:block;font-family:'Jost';font-weight:500;font-size:16px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin-bottom:4px}}
.c2 .pr .fr{{color:var(--champ)}}
.pr .r{{font-family:'Jost';font-weight:500;font-size:29px;margin-right:1px}}
.tg{{font-size:17.5px;margin-top:8px;color:var(--muted);line-height:1.25}}
.c2 .tg{{color:#F1DFC9}}
.band{{position:relative;z-index:1;background:var(--sage);padding:8px 24px;font-size:17px;font-weight:600;letter-spacing:.06em;color:var(--terra2);border-top:1px solid #E3D3CC}}
.row{{border-top:1px solid #EFE6DA;min-height:52px}}
.lab{{padding:9px 14px 9px 24px;font-size:21px;line-height:1.25;align-self:center}}
.cell{{display:flex;align-items:center;justify-content:center;border-left:1px solid #EFE6DA}}
.cell.c2{{border-left:none}}
.tk{{color:var(--gold);display:flex}}
.c2 .tk{{color:var(--terra2)}}
.no{{width:20px;height:2px;background:#D9CFC4;border-radius:2px}}
.notes{{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:16px}}
.note{{background:#fff;border-radius:8px;box-shadow:0 4px 6px rgba(0,0,0,.07);padding:12px 20px;border-top:4px solid var(--champ)}}
.note b{{display:block;font-family:'Cormorant';font-weight:700;font-size:26px;color:var(--terra2);letter-spacing:-.01em;margin-bottom:4px}}
.note p{{font-size:19.5px;line-height:1.3}}
.cta{{background:var(--terra);color:var(--cream);margin:14px 0 0;border-radius:8px;padding:16px 28px;text-align:center}}
.cta h3{{font-family:'Cormorant';font-weight:600;font-size:31px;letter-spacing:-.02em}}
.cta p{{font-size:20px;color:#F1DFC9;margin-top:4px;line-height:1.3}}
.contact{{display:flex;justify-content:center;gap:40px;padding:16px 0 24px;font-size:20px;color:var(--muted)}}
.contact b{{color:var(--terra2);font-weight:600}}
</style></head><body>
<header><div class="frame"></div>
  <img src="data:image/jpeg;base64,{logo}" alt="Saffron">
  <div class="co">COLLECTIVE</div>
  <div class="rule"></div>
  <h1>Our planning options</h1>
  <div class="sub">A flat fee, never a percentage of your budget</div>
</header>
<div class="wrap">
  <div class="table">
    {heads()}
    {body()}
  </div>
  <div class="notes">
    <div class="note"><b>D&eacute;cor &amp; Styling</b><p>Custom for each event, and can be added to any option.</p></div>
    <div class="note"><b>Hospitality</b><p>Quoted separately from our planning fee.</p></div>
  </div>
  <div class="cta">
    <h3>Not sure which one fits?</h3>
    <p>Our Founders will walk you through the exact scope on a quick 20-minute call.</p>
  </div>
  <div class="contact"><span>Full details: <b>saffroncollective.in/pricing</b></span><span>Call: <b>+91 78141 52904</b></span></div>
</div>
</body></html>"""
(d / "pricing2.html").write_text(html, encoding="utf-8")
print("ok")
