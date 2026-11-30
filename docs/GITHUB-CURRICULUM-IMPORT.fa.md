# تکمیل ورود درس‌ها روی GitHub Actions

این روش فرمان انتقال را روی ماشین GitHub اجرا می‌کند. پس از شروع کار، خاموش‌شدن
ترمینال یا قطع اینترنت کامپیوتر، انتقال بین GitHub و Supabase را قطع نمی‌کند.
تا زمانی که تنظیمات و فایل‌ها را روی GitHub ثبت نکرده‌ای، کاری روی دیتابیس اجرا نمی‌شود.

پچ برای نسخهٔ فعلی پروژه با هر چهار پچ قبلی آماده شده است؛ آن‌ها را دوباره اعمال نکن.
فقط workflow، این راهنما و استثنای دیپلوی workflow اضافه می‌شوند؛ schema، dependency
و روش ثبت درس‌ها تغییر نمی‌کنند. اجرای ابری همان واردکنندهٔ تست‌شدهٔ preuploaded است.

## ۱. پچ را اعمال کن

`Dentora-GitHub-cloud-import.patch` را در `D:\dev\dento\dentora` قرار بده:

```powershell
cd "D:\dev\dento\dentora"
git apply --check .\Dentora-GitHub-cloud-import.patch
if ($LASTEXITCODE -eq 0) {
    git apply .\Dentora-GitHub-cloud-import.patch
}
```

اگر خطا دیدی، خروجی همان خطا را بفرست. ایمپورت محلی را هم‌زمان اجرا نکن.

## ۲. نگاشت تصاویر خودت را در ریپوی داده قرار بده

همان فایل ساخته‌شده روی کامپیوترت را استفاده کن:

```text
D:\dev\dento\Dentora-Course-Media\image-manifest.json
```

صفحهٔ زیر را باز کن:

https://github.com/aminmansuri1377/dentora-data/upload/main

فقط `image-manifest.json` را انتخاب یا داخل صفحه بکش و تغییر را روی شاخهٔ `main`
ثبت کن. مقصد باید **ریشهٔ ریپوی dentora-data** باشد؛ کنار پوشه‌های `deutsch traslate`
و `quelle`. فایل را تغییر نام نده. تصویرها، پوشهٔ curriculum یا کل پروژه را آپلود نکن.

این فایل نگاشت هش‌ها و نام تصاویر است و کلید یا رمز ندارد. حتماً فایل موجود خودت
را استفاده کن؛ آماده‌سازی دوبارهٔ تصاویر روی سیستم‌عامل دیگری ممکن است برای برخی
تصاویر خروجی متفاوت بسازد. تصاویر فعلی در Storage دوباره آپلود نمی‌شوند.

## ۳. کد فعلی پروژه را روی GitHub پوش کن

Actions نسخهٔ روی GitHub را اجرا می‌کند. تمام تغییرات پچ‌های قبلی و workflow جدید
باید در `DentoraDeutsch` روی `master` ثبت شده باشند. از همان پروژهٔ فعلی:

```powershell
cd "D:\dev\dento\dentora"
npm run deploy:check
git status --short
git add .
git commit -m "Add cloud curriculum import workflow"
git push origin master
```

در `git status` فایل‌های داده و `.env` نباید دیده شوند. پچ، ZIP و `.env` با قوانین
فعلی گیت کنار گذاشته می‌شوند؛ خود داده‌ها هم در پوشهٔ بیرون پروژه قرار دارند.
اگر پیام `nothing to commit` آمد و تغییرات قبلاً ثبت شده‌اند، فقط push لازم است.

## ۴. دو Repository Secret اضافه کن

در ریپوی **DentoraDeutsch** مسیر زیر را باز کن:

`Settings → Secrets and variables → Actions → Repository secrets → New repository secret`

لینک مستقیم:

https://github.com/aminmansuri1377/DentoraDeutsch/settings/secrets/actions

| نام Secret                    | مقداری که از تنظیمات فعلی پروژه‌ات کپی می‌کنی       |
| ----------------------------- | --------------------------------------------------- |
| `DENTORA_IMPORT_DATABASE_URL` | مقدار `DATABASE_URL` مربوط به همان دیتابیس Supabase |
| `DENTORA_IMPORT_SUPABASE_URL` | مقدار `SUPABASE_URL` مربوط به همان پروژه            |

فقط مقدار را کپی کن؛ نام متغیر، علامت مساوی و کوتیشن اطراف مقدار را در Value نگذار.
اگر متغیر در هر دو فایل `.env.local` و `.env` تعریف شده، مقدار مؤثر `.env.local`
را استفاده کن، چون فرمان‌های فعلی پروژه هم همان را مقدم می‌دانند.
این دو مقدار را در چت یا فایل عمومی گیت نگذار؛ آن‌ها را فقط در قسمت Secrets وارد کن.

گواهی CA عمومی موجود در `certs/supabase-ca.crt` استفاده می‌شود؛ نیازی به Storage
service key، رمز ایمیل، Stripe یا کل فایل env نیست. اتصال TLS با بررسی گواهی برقرار می‌شود.

## ۵. انتقال را اجرا کن

در ریپوی DentoraDeutsch:

۱. تب `Actions` را باز کن.
۲. workflow با نام `Import German curriculum` را انتخاب کن.
۳. `Run workflow` را بزن، شاخهٔ `master` را انتخاب کن و اجرا کن.

https://github.com/aminmansuri1377/DentoraDeutsch/actions/workflows/import-german-curriculum.yml

این workflow فقط دستی اجرا می‌شود؛ push یا deploy آن را خودکار اجرا نمی‌کند.
نیاز نیست دستور ایمپورت را در PowerShell دوباره اجرا کنی. پس از شروع، می‌توانی
صفحه را ببندی؛ نتیجه در همان اجرای Actions باقی می‌ماند.

## مراحل و نتیجهٔ مورد انتظار

- `Check required settings`: وجود و قالب دو Secret بررسی می‌شود؛ مقدارشان چاپ نمی‌شود.
- `Fetch data into the temporary directory`: ریپوی داده و manifest در پوشهٔ موقت
  ماشین GitHub، بیرون پروژهٔ برنامه، قرار می‌گیرند.
- نصب dependencyهای قفل‌شده و تولید Prisma Client.
- بررسی نبود دادهٔ آموزشی در پروژهٔ دیپلوی.
- `Verify existing Storage files before importing`: نگاشت و مشخصات همهٔ تصاویر
  پیش از هر ثبت درس بررسی می‌شوند؛ این مرحله خودش تغییری در داده نمی‌دهد.
- `Import and publish remaining lessons`: درس‌های باقی‌مانده وارد و منتشر می‌شوند.
- `Verify all 2161 lessons`: تعداد درس‌ها و ساختار سؤال‌ها و منابع بررسی می‌شود.

موفقیت کامل یعنی در لاگ‌ها هم `GERMAN_IMPORT_OK` و هم `GERMAN_DATABASE_OK` دیده شود
و اجرای workflow سبز باشد. سپس درس و تصاویر را در `/lernen` و ویرایش را در
`/panel/curriculum` بررسی کن. درس‌های موجود، ویرایش ادمین و سابقهٔ کاربران حفظ می‌شوند.

اگر اجرا شکست خورد، اولین مرحلهٔ قرمز را باز کن و فقط متن خطای همان مرحله را بفرست.
برای تلاش دوباره از `Re-run failed jobs` همان اجرا استفاده کن یا workflow را دوباره
اجرا کن؛ درس‌های قبلاً ثبت‌شده دوباره ساخته نمی‌شوند. اجراهای هم‌زمان این workflow
در صف قرار می‌گیرند و اجرای فعال را قطع نمی‌کنند.

اگر `CLOUD_MANIFEST_MISSING` دیدی، فایل مرحلهٔ ۲ در ریشهٔ شاخهٔ main ریپوی داده نیست.
اگر `CLOUD_IMPORT_CONFIG_MISSING` دیدی، نام یا مقدار یکی از دو Secret درست ثبت نشده است.
اگر `PREUPLOADED_MEDIA_INCOMPLETE` یا `MEDIA_MANIFEST_MISSING` دیدی، نگاشت، فایل‌های
Storage یا نسخهٔ دادهٔ روی GitHub با مجموعهٔ فعلی منطبق نیست؛ همان خطا را بفرست.

آزمایش محلی، ساختار workflow و کد واردکننده را بررسی می‌کند؛ اتصال واقعی ماشین
GitHub به Supabase خودت پس از اجرای workflow مشخص می‌شود.
