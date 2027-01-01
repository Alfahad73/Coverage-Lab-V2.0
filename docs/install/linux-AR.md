<div dir="rtl">

# لينكس

[كل الأدلة](README-AR.md) · [English](linux.md)

للأنظمة 64 بت بمعالجات Intel أو AMD أو ARM، مثل Debian وUbuntu وFedora وArch. لأجهزة Pi اقرأ [دليل راسبيري باي](raspberry-pi-AR.md) أولًا.

## قبل البدء

- الأدوات `curl` و`tar` و`gzip` و`sha256sum`، وهي موجودة في معظم الأنظمة.
- الأداة `openssl`، فقط لفتح الصفحة من أجهزة أخرى.
- Node.js من 22.18 فأحدث. إن لم يوجد أو كان قديمًا، يعرض المثبّت تنزيل إصدار LTS الرسمي داخل مجلد البرنامج ويتحقق من بصمته، ولا يغيّر نظامك. في Alpine نفّذ `apk add nodejs npm` بدلًا من ذلك.

لا حاجة إلى صلاحيات root.

## التثبيت

من الحزمة الجاهزة:

<div dir="ltr">

```sh
tar xzf wingbits-coverage-lab-*-linux-x64.tar.gz
cd wingbits-coverage-lab-*-linux-x64
sh install.sh
```

</div>

من المصدر نفّذ `sh install.sh` داخل المجلد. يسألك عن اللغة ومجلد البيانات والتشغيل مع الجهاز.

| الخيار | ما يفعله |
|---|---|
| `--service` | التشغيل مع الجهاز |
| `--network` | فتح الصفحة للأجهزة الأخرى عبر HTTPS وبكلمة مرور |
| `--receivers=192.0.2.10,192.0.2.11` | مع `--network`: المستقبلات المسموح بإضافتها من الصفحة |
| `--data=/folder` | مكان حفظ التسجيلات |
| `--yes` | دون أسئلة وبالخيارات الافتراضية |

افتح http://127.0.0.1:8505/.

## الاستخدام اليومي

مع الخدمة:

<div dir="ltr">

```sh
systemctl --user status coverage-lab
systemctl --user restart coverage-lab
systemctl --user stop coverage-lab
journalctl --user -u coverage-lab -f
```

</div>

ومن دونها يشغّله `sh run.sh` في النافذة، ويحفظ Ctrl+C البيانات ويوقفه.

إذا توقف عند تسجيل الخروج فنفّذ `sudo loginctl enable-linger $USER` مرة واحدة.

## فتحه من جهاز آخر

**دون فتح أي منفذ**، من الحاسوب الآخر:

<div dir="ltr">

```sh
ssh -L 8505:127.0.0.1:8505 user@machine
```

</div>

ثم افتح http://127.0.0.1:8505/ عليه.

**على شبكتك المحلية** ثبّت بالخيارين `--network --receivers=<عناوين المستقبلات>` وافتح `https://<عنوان الجهاز>:8505/`. تُنشأ الشهادة على جهازك، لذا يحذّرك المتصفح أول مرة. كلمة المرور الأولى في `coverage-lab/.secrets/password`، وغيّرها من **الإعدادات**. إن كان الجدار الناري مفعّلًا فاسمح بالمنفذ 8505 من شبكتك فقط.

تحتفظ النسخة المثبّتة بإعداداتها. لتحويلها إلى الوصول عبر الشبكة أوقفها، وانقل `coverage-lab/.env` إلى مكان آخر، وشغّل المثبّت بالخيارين `--network --data=<مجلد جديد>`، ثم أعد قيمة `DATA_DIR` في الملف الجديد إلى مجلدك القديم.

## التحديث

1. نفّذ `systemctl --user stop coverage-lab` ثم خذ [نسخة احتياطية](../../tools/Backup.md).
2. فك الحزمة الجديدة فوق المجلد بالأمر `tar xzf … --strip-components=1 -C <folder>`، أو نفّذ `git pull`.
3. شغّل `sh install.sh` من جديد، فيحتفظ بإعداداتك ويعيد بناء نسخة المصدر.

## الإزالة

<div dir="ltr">

```sh
systemctl --user disable --now coverage-lab
rm ~/.config/systemd/user/coverage-lab.service
```

</div>

ثم احذف المجلد. يحذف ذلك التسجيلات أيضًا ما لم تكن في مكان آخر.

</div>
