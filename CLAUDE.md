# Penaltı

Tarayıcı oyunu. Arayüz Türkçe, build adımı yok. Canlı: https://penalti.canturkkemin.workers.dev
İki kişilik penaltı atışları.

## Komutlar
- Test: `node test.js` (kural değişikliğinden sonra çalıştır)

## Yayın
- `git push` siteyi **güncellemez**; Cloudflare Worker `penalti` elle deploy edilir.
- Bulut/telefon oturumundan deploy etmeye çalışma; "bilgisayardan deploy gerekiyor" de.
- Bilgisayardan, onayımla: `index.html style.css rules.js app.js online.js` boş bir klasöre kopyalanır, sonra
  `wrangler deploy --config /dev/null --name penalti --assets <klasör> --compatibility-date 2026-12-16`
- JS/CSS değiştiyse `index.html` içindeki `?v=N` sürümünü artır.
- Firebase projesi: `penalti-games`. `database.rules.json` değişirse kurallar ayrıca yayınlanmalı.

## Çalışma şekli
- Benimle Türkçe konuş.
- Commit ve push'u yalnız ben isteyince yap.
