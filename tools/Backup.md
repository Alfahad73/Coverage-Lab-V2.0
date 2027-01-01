# النسخ الاحتياطي والاستعادة · Coverage Lab

نفّذ الأوامر من المجلد الأب الذي يحتوي على `coverage-lab` و`tools`. يتطلب التشغيل Node.js 22.18 أو أحدث واعتمادات المشروع المثبتة داخل `coverage-lab`. تبقى قاعدة التسجيل قيد التشغيل أثناء النسخ. تختار وجهة النسخة بتمرير مسار مجلد **جديد**، ويمكن أن يكون على قرص آخر. لا يستخدم البرنامج قرصًا خارجيًا دون أن تحدد مساره.

## نسخة مشفّرة

```powershell
node tools/backup.mjs save E:/Backups/coverage-001 --encrypted
node tools/backup.mjs verify E:/Backups/coverage-001 --encrypted
node tools/backup.mjs restore E:/Backups/coverage-001 D:/Coverage-Restore-NEW --encrypted
```

- استبدل حرف القرص والمسارات بما يناسبك. اكتب عبارة مرور فريدة طويلة في الطلب المخفي وأعد إدخالها عند الحفظ. الحد الأدنى 12 محرفًا. احتفظ بها في مدير كلمات مرور منفصل، فليس للمشروع مفتاح استرداد.
- لا تضع العبارة في سطر الأوامر أو نصوص الإعداد. يقبل الخيار `--passphrase-stdin` مع `--encrypted` سطرًا واحدًا بترميز UTF-8 من أنبوب يديره مصدر أسرار موثوق. لا يُستخدم للإدخال اليدوي.
- تحتفظ الوجهة بفهرس مشفّر `manifest.clb` وملفات `part-*.clb`. انقل المجلد كاملًا. ينكشف عدد الملفات وأحجامها التقريبية. لا تُعرض أسماؤها الأصلية في المجلد المشفّر. يستخدم النسخ الحي من SQLite ملفًا مؤقتًا غير مشفّر لقاعدة واحدة في كل مرة على جهاز التشغيل. استخدم مجلدًا مؤقتًا محميًا وراجع بقايا الملفات بعد أي انطفاء مفاجئ.
- يتأكد البرنامج من سلامة كل ملف وقاعدة البيانات قبل إنشاء مجلد الاستعادة. تخرج الملفات المستعادة **غير مشفّرة**. احتفظ بها في مكان خاص. راجع `.env` وتحقق من `DATA_DIR` ومن الأذونات قبل التشغيل كي لا تشير النسخة المستعادة إلى السجل الأصلي. ثبّت الاعتمادات وأعد البناء منفصلًا. لا تشغّل مسجّلين على قاعدة بيانات واحدة.
- تُستبعد `.secrets` وأقفال التنفيذ وملفات الاعتمادات المؤقتة وحزم التوزيع. يشمل النسخ الإعدادات الخاصة و`.env` وبيانات المصادقة المحفوظة في `access.json`. احتفظ بأي سر خارجي ضروري للإقلاع منفصلًا. لا تشارك النسخ أو مجلد الاستعادة.

## موقع البيانات وتوقيت النسخة

عندما تكون بيانات التطبيق خارج مساره المعتاد استخدم `--data-dir` في أمر الحفظ فقط وحدد المجلد الذي يحتوي على `stations.json`. تُحفَظ نسخة هذا المصدر بدل مجلد البيانات الافتراضي وتُستعاد داخل `coverage-lab/data`. لا يجري تنزيل بيانات من محطات جديدة.

```sh
node tools/backup.mjs save /mnt/backup/coverage-002 --encrypted --data-dir /mnt/private/coverage-data
node tools/backup.mjs verify /mnt/backup/coverage-002 --encrypted
```

تُنسخ قواعد المحطات بالتتابع عبر واجهة SQLite للنسخ الحي. قد لا تتضمن النسخة آخر دفعة لم تُحفَظ. لا تفترض تطابق لحظة كل ملف عند استمرار التسجيل. إذا توقفت العملية قبل اكتمالها، اختر مجلدًا جديدًا للمحاولة التالية. يجري التحقق من النسخة بعد كل عملية حفظ ناجحة. يبقى حذف النسخ القديمة قرارًا يدويًا.

## Plain snapshots and recovery

The original commands still accept local snapshots made before encryption was added. Use only trusted sources. A plain backup includes private settings and station data. Anyone with access can read it. Keep it on a protected disk.

```sh
node tools/backup.mjs save backups/snapshot-new
node tools/backup.mjs verify backups/snapshot-new
node tools/backup.mjs restore backups/snapshot-new ../coverage-restored-new
```

For encrypted backups append `--encrypted` to each command. Enter a dedicated passphrase in the hidden prompt. Store it separately. For automation, a trusted secret manager can provide one UTF-8 line with `--passphrase-stdin`. Avoid command-line secrets and shell history. Select another drive using the destination directory. Use a new destination for each snapshot and restore. During save and verification, allow enough private local temporary space for the largest database. Temporary plaintext may remain after sudden interruption. Restored files are plaintext.

For an external data root, add `--data-dir /path/to/data` to the save command. This replaces the default data folder in the snapshot. Recovery places it at `coverage-lab/data`. Review any old absolute paths and credentials before launching the restored copy. Reinstall dependencies and rebuild. Keep the original data until you have validated the recovered history. App dependencies, temporary files, runtime locks, `.secrets`, and release bundles are skipped. Preserve external bootstrap credentials separately. Existing `.env` and `access.json` are included. A live SQLite backup is consistent per database. The newest buffered samples may not yet be durable, and different files may represent different times.

## Format and verification

The encrypted format uses Node's [cryptography library](https://nodejs.org/api/crypto.html) with AES-256-GCM, random 96-bit nonces, and 128-bit authentication tags. The encrypted index and each item are authenticated. A random 128-bit salt and scrypt derive the per-backup key with N = 131072, r = 8 and p = 1. See [OWASP guidance on storage](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html) and [scrypt parameters](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Each file has a SHA-256 digest and each SQLite file is checked with `integrity_check`. The CLI validates all parts before creating a restore directory. Verification of plaintext snapshots cannot authenticate their origin. The integrity checks assume trusted local folders and do not protect unlocked systems or data displayed on screen.

Run `node --test tools/backup.test.mjs` to check synthetic backups in disposable local directories.
