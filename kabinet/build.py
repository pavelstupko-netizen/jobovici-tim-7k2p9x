# Сборка кабинета: вшивает снимок данных (snapshot_rows.json) и логотип (logo.txt) в app.src.html → index.html
import json, pathlib
H = pathlib.Path(__file__).parent
rows = json.load(open(H / 'snapshot_rows.json', encoding='utf-8'))
def recs(name): h = rows[name][0]; return [dict(zip(h, r)) for r in rows[name][1:]]
settings = {r[0]: r[1] for r in rows['Настройки'][1:]}; settings.update({'multDraw': 3, 'multWin': '', 'multLoss': '', 'medalPoints': '3,2,1'})
matches = recs('Матчи')
for m in matches: m['Счёт'] = str(m['Счёт']).lstrip("'")
snap = dict(ok=True, generatedAt='2026-12-25', players=recs('Игроки'), matches=matches, ratings=recs('Оценки'), events=recs('События'), engagementSnapshot=recs('Вовлечённость'), settings=settings)
logo = (H / 'logo.txt').read_text().strip()
s = (H / 'app.src.html').read_text(encoding='utf-8')
(H / 'index.html').write_text(s.replace('__SNAPSHOT__', json.dumps(snap, ensure_ascii=False).replace('</', '<\\/')).replace('<img id="logo" alt="Jobovići">', '<img id="logo" src="%s" alt="Jobovići">' % logo), encoding='utf-8')
print('ok', (H / 'index.html').stat().st_size // 1024, 'KB')
