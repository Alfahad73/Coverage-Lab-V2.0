<div dir="rtl">

# دوكر

[كل الأدلة](README-AR.md) · [English](docker.md)

وصفة واحدة لأجهزة Intel وAMD وARM بنسخة 64 بت: لينكس، أو راسبيري باي بنظام 64 بت، أو جهاز NAS، أو Docker Desktop على ويندوز وماك.

## قبل البدء

برنامج Docker Engine مع إضافة Compose من الإصدار 2.24 فأحدث. تحقق بالأمر `docker compose version`.

- **Debian أو Raspberry Pi OS بنسخة 64 بت**: اتبع [دليل Docker لنظام Debian](https://docs.docker.com/engine/install/debian/). صفحة Docker الخاصة براسبيري باي لأنظمة 32 بت فقط.
- **Ubuntu وغيره**: [صفحة تثبيت Docker](https://docs.docker.com/engine/install/).
- **ويندوز وماك**: برنامج [Docker Desktop](https://docs.docker.com/desktop/).

لا حاجة إلى Node.js.

## التثبيت

نزّل المصدر بالأمر `git clone` أو من **Code ثم Download ZIP**، ثم نفّذ:

<div dir="ltr">

```sh
cd coverage-lab
docker compose up -d --build
docker compose exec coverage-lab cat /data/initial-password
```

</div>

يطبع الأمر الأخير كلمة مرور المالك الأولى. افتح http://127.0.0.1:8505/ على الجهاز نفسه، وسجّل الدخول، ثم غيّرها من **الإعدادات**.

يبدأ البرنامج بمحطتين تجريبيتين. للبدء دونهما ضع `DEMO=off` في ملف اسمه `.env` بجانب `compose.yaml` قبل أول تشغيل.

## فتحه من أجهزة أخرى

اكتب في ملف `.env` بجانب `compose.yaml` المستقبلات المسموح بإضافتها من الصفحة، مثل `CL_RECEIVER_HOSTS=192.0.2.10,192.0.2.11`، ثم نفّذ:

<div dir="ltr">

```sh
docker compose -f compose.yaml -f compose.lan.yaml up -d --build
```

</div>

افتح `https://<عنوان الجهاز>:8505/`. تُنشأ الشهادة عند أول تشغيل، فيحذّرك المتصفح مرة واحدة. استخدم خياري `-f` نفسيهما في الأوامر اللاحقة. تتجاوز قواعد Docker جدرانًا نارية مثل ufw، فلا توجّه هذا المنفذ من جهاز التوجيه إلى الإنترنت أبدًا.

## إضافة مستقبل

استخدم عنوان IP. إذا كان المستقبل على جهاز Docker نفسه فعنوانه `host.docker.internal` وليس `127.0.0.1`. الأسماء مثل `raspberrypi.local` لا تعمل غالبًا داخل الحاوية.

## الاستخدام اليومي

| | |
|---|---|
| الحالة | `docker compose ps` |
| السجل | `docker compose logs -f` |
| الإيقاف مع بقاء البيانات | `docker compose down` |
| التشغيل من جديد | `docker compose up -d` |

يعود البرنامج إلى العمل مع Docker. التسجيلات في وحدة التخزين `wingbits-coverage-lab-v2`. لا تنفّذ `docker compose down -v` ولا تحذف هذه الوحدة إلا إذا أردت محو التسجيلات.

## النسخ الاحتياطي

<div dir="ltr">

```sh
docker compose stop
docker run --rm -v wingbits-coverage-lab-v2:/data:ro -v "$PWD":/out alpine tar czf /out/coverage-lab-data.tar.gz -C /data .
docker compose start
```

</div>

يحتوي الملف على عناوين المحطات وسجل كلمة المرور، فاحفظه في مكان خاص.

## التحديث

نفّذ `git pull` أو فك المصدر الجديد فوق المجلد، ثم `docker compose up -d --build`.

## الإعدادات

يمكن وضع أي إعداد من `.env.example` في `.env`. تتبع المنطقة الزمنية الجهاز في لينكس. حدّدها في ويندوز وماك، مثل `TIME_ZONE=Europe/London`.

</div>
