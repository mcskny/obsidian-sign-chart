# Sign Chart (İşaret Tablosu) — Obsidian eklentisi

[English](README.md) · **Türkçe**

`sign-chart` kod bloklarından ders kitabı görünümünde **işaret tabloları** ve **değişim tabloları** çizer.
Açık/koyu temaya kendiliğinden uyar, hücrelerde LaTeX (`$...$`) destekler ve polinom / rasyonel
fonksiyonlarda tabloyu **otomatik olarak hesaplayabilir**.

## 1. Elle yazılan tablo

````markdown
```sign-chart
roots: -2, 0 [double], 2 [undefined]
f'(x): +, 0, -, 0, -, ||, +
f(x): up, Maks, down, , down, -∞ || -∞, up
```
````

**`roots:`** (veya `x:` / `kökler:`) — kökler, soldan sağa. Her köke bir işaret eklenebilir:

| Yazım | Anlamı | Görünüm |
|---|---|---|
| `2` | basit kök | kesikli çizgi, `0` |
| `0 [double]` / `[çift]` | çift katlı kök (işaret değişmez) | `0` çift halka içinde |
| `2 [undefined]` / `[tanımsız]` | tanımsız nokta | tablo boyunca çift dikey çizgi `‖` |

Kök etiketleri LaTeX olabilir: `roots: $-\sqrt{2}$, 1/2, $\pi$`.

**Satırlar** — `etiket: hücre, hücre, ...`. `n` kök varsa bir satır üç biçimde yazılabilir:

| Hücre sayısı | Biçim | Örnek (3 kök) |
|---|---|---|
| `n + 1` | yalnızca aralıklar; köklere `0` / `‖` otomatik konur | `f'(x): +, -, -, +` |
| `2n + 1` | aralıklar ve kökler sırayla | `f'(x): +, 0, -, 0, -, \|\|, +` |
| `2n + 3` | baştaki `-∞` ve sondaki `+∞` sütunları dahil (limitler) | `f(x): $-\infty$, up, 64, down, ... , $+\infty$` |

Hücre sözlüğü:

- İşaret: `+`, `-`, `0`, `||` (tanımsız)
- Ok (satırda bir ok varsa satır **değişim satırı** olur): `up` / `artan` / `↗`, `down` / `azalan` / `↘`, `const` / `sabit` / `→`
- Diğer her şey metin veya `$LaTeX$` olarak yazılır: `Maks`, `Min (2, -64)`, `$f(-2)=64$`
- Değişim satırında tanımsız noktada sol/sağ limit: `-∞ || +∞`
- Değerler oklara göre otomatik yerleşir: ↗ sonra ↘ ise üstte (maks), ↘ sonra ↗ ise altta (min).

Virgüller `( )`, `[ ]`, `{ }` ve `$…$` içinde bölmez, yani `Maks (-2, 64)` tek hücredir.
`#` veya `//` ile başlayan satırlar yorumdur.

## 2. Otomatik tablo

````markdown
```sign-chart
auto: f(x) = 3x^5 - 20x^3
```
````

Eklenti türevi alır, gerçek kökleri bulur, tanımsız noktaları ve ±∞ limitlerini hesaplar,
ve kökleri güzel biçimde yazar (`2`, `-\frac{1}{2}`, `\sqrt{3}`, `1 + \sqrt{2}` …).

- Desteklenen: polinomlar ve rasyonel fonksiyonlar — sayılar, değişken, `+ - * / ^`, parantez,
  örtük çarpma (`2x(x-1)^2`), `x²` gibi üst simgeler.
- `show:` hangi satırların gösterileceğini seçer (varsayılan `f', var`):
  `f` (fonksiyonun işareti), `f'`, `f''`, `var` (değişim satırı).

````markdown
```sign-chart
auto: f(x) = (x^2 - 4) / (x - 1)
show: f, f', var
```
````

Değişken adı başlıktan alınır: `auto: g(t) = t^3 - 3t`.

## 3. Konvekslik / konkavlık (bükeylik)

**Otomatik:** `show:` listesine `f''` veya `conc` (`bükeylik`) ekleyin:

````markdown
```sign-chart
auto: f(x) = x^4 - 6x^2
show: f', f'', conc, var
labels: on
```
````

- `conc` satırı her aralıkta **∪ konveks** (f'' > 0) veya **∩ konkav** (f'' < 0) çizer.
- f'' veya `conc` gösterildiğinde değişim satırındaki oklar **eğri ok** olur:
  artan-konveks, artan-konkav, azalan-konveks, azalan-konkav.
- f''nin işaret değiştirdiği noktalar **büküm noktası** olarak işaretlenir (noktalı mor çizgi + "Büküm N.").
- `labels: on` yerel ekstremumlara da "Maks" / "Min" yazar; `labels: off` tüm etiketleri kapatır.

**Elle:**

````markdown
```sign-chart
roots: -1 [inflection], 1 [inflection]
f''(x): ∪, ∩, ∪
f(x): up convex, up concave, up convex
```
````

| Yazım | Anlamı |
|---|---|
| `∪`, `convex`, `konveks`, `cup` | konveks (yukarı bükey) |
| `∩`, `concave`, `konkav`, `cap` | konkav (aşağı bükey) |
| `up convex`, `artan-konkav`, `↗∪`, `down cap` … | eğri ok (yön + bükeylik, herhangi bir sırayla) |
| `[inflection]` / `[büküm]` / `[bn]` | kökü büküm noktası olarak işaretle |
| `[max]` / `[min]` | değişim satırına Maks/Min etiketi ekle |

Değiştiriciler birleştirilebilir: `0 [double, inflection]`. ∪/∩ hücrelerine tıklayarak da değiştirebilirsiniz.

## 4. Komutlar ve ayarlar

- **Insert Sign Chart template** — imlecin olduğu yere düzenlenebilir bir şablon ekler.
- **Insert automatic Sign Chart (from a function)** — `auto:` şablonu ekler.
- **Insert convexity / concavity chart (konveks / konkav)** — bükeylik şablonu ekler.
- **Tıkla-düzenle** — elle yazılmış tablolarda bir `+`/`−` işaretine veya oka tıklamak onu değiştirir
  ve nottaki kod bloğunu günceller (`+ ↔ −`, `up → down → const`).
- Ayarlar: işaretleri renklendirme, kök çizgisi stili (kesikli/düz), etiket dili (Türkçe/English; başlangıçta Obsidian'ın diline uyar), tıkla-düzenle açık/kapalı.

Yazım hatasında blok içinde satır numarasıyla açıklayıcı bir hata ve örnek sözdizimi gösterilir.

## 5. Derleme ve kurulum (macOS)

Gereken: Node.js 18+ (`brew install node`).

```bash
cd obsidian-sign-chart
npm install
npm run build        # tip kontrolü + main.js üretir
npm test             # hesaplama motoru testleri
```

Kasaya (vault) kopyalayın — `VAULT` yerine kendi kasa yolunuzu yazın:

```bash
VAULT="$HOME/Documents/MyVault"
mkdir -p "$VAULT/.obsidian/plugins/sign-chart"
cp main.js manifest.json styles.css "$VAULT/.obsidian/plugins/sign-chart/"
```

Sonra Obsidian'da: **Settings → Community plugins** → (gerekirse *Turn on community plugins*) →
listeyi yenileyin → **Sign Chart**'ı etkinleştirin.

Geliştirme sırasında `npm run dev` dosyaları izleyip `main.js`'i her değişiklikte yeniden üretir;
eklenti klasörüne sembolik bağ koyarak (`ln -s "$PWD" "$VAULT/.obsidian/plugins/sign-chart"`)
Obsidian'da *Reload app without saving* ile anında deneyebilirsiniz.

## Dosya yapısı

```
obsidian-sign-chart/
├── manifest.json
├── package.json / tsconfig.json / esbuild.config.mjs
├── styles.css
├── src/
│   ├── main.ts      # eklenti, komutlar, ayarlar, tıkla-düzenle
│   ├── model.ts     # DSL ayrıştırıcı ve tablo modeli
│   ├── auto.ts      # otomatik mod: türev, kökler, limitler
│   ├── algebra.ts   # polinom / rasyonel cebir, kök bulma, sayı biçimleme
│   └── render.ts    # HTML/SVG çizimi + MathJax
└── test/run.mjs     # Node testleri
```

## Lisans

[GPL-3.0](LICENSE)
