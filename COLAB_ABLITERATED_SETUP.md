# راه‌اندازی مدل‌های Abliterated در NavaAI با GPU رایگان Colab

این مسیر NavaAI را به یک سرور موقت GGUF وصل می‌کند. مدل روی گوشی دانلود یا اجرا نمی‌شود؛ فایل مدل روی runtime ابری Colab اجرا می‌شود و NavaAI فقط درخواست‌های چت را به API آن می‌فرستد.

## پروژهٔ متن‌باز مورد استفاده

ما از پروژهٔ [Free LLM Colab Playground](https://github.com/CodeyNotFound/free-llm-colab-playground) به‌عنوان runtime آماده استفاده می‌کنیم. این پروژه با llama.cpp کار می‌کند، مدل‌های GGUF را از Hugging Face کشف و بارگیری می‌کند، و یک API سازگار با OpenAI با کلید تصادفی می‌سازد. مجوز مخزن Apache-2.0 است. کد آن در این مخزن کپی نشده؛ NavaAI از API استاندارد آن استفاده می‌کند.

**وضعیت آزمایش:** README همین پروژه تصریح می‌کند که بارگذاری کامل CUDA و رفتار خطای کمبود حافظه هنوز باید روی یک Colab T4 واقعی end-to-end اعتبارسنجی شود. بنابراین این مسیر فعلاً آزمایشی است؛ پیش از اتکا به آن، یک نشست کوتاه با مدل کوچک‌تر یا همین Q4 اجرا و پاسخ واقعی را بررسی کن. ما نیز هنوز اجرای زنده در حساب Colab تو را آزمایش نکرده‌ایم.

- [Notebook آماده برای Google Colab](https://colab.research.google.com/github/Abolfazlsoltan/AI/blob/feature/qwen3-abliterated-cloud/colab/NavaAI_Qwen3_Colab.ipynb)
- [راهنمای اصلی پروژه](https://github.com/CodeyNotFound/free-llm-colab-playground)
- [مستندات API](https://github.com/CodeyNotFound/free-llm-colab-playground/blob/main/docs/api.md)
- [مستندات امنیت](https://github.com/CodeyNotFound/free-llm-colab-playground/blob/main/docs/security.md)

## مدل پیشنهادی Abliterated

برای گفت‌وگوی معمولی، نسخهٔ Instruct را انتخاب کن، نه Thinking:

- مخزن Hugging Face: `prithivMLmods/Qwen3-4B-2507-abliterated-GGUF`
- فایل: `Qwen3-4B-Instruct-2507-abliterated.Q4_K_M.gguf`
- حجم اعلام‌شده در Model Card: حدود 2.5 GB
- Context اولیه: 4096

در رابط Playground، شناسهٔ مخزن را وارد کن، فایل بالا را از فهرست واقعی GGUFها انتخاب کن، برآورد حافظه را بررسی کن، فایل را دانلود کن و سپس Start model را بزن. اگر GPU رایگان موجود نباشد یا حافظه کافی نباشد، Colab ممکن است runtime متفاوتی بدهد یا بارگیری مدل شکست بخورد؛ در آن حالت Q4_K_S یا Q3_K_M و context کوچک‌تر را امتحان کن.

## ذخیرهٔ دائمی مدل و جلوگیری از دانلود دوباره

نسخهٔ اختصاصی Notebook در این مخزن، پیش از نصب Playground، Google Drive را mount می‌کند و پوشهٔ مدل‌ها را به مسیر `MyDrive/NavaAI/models` وصل می‌کند. بنابراین:

- دانلود اول مدل از Hugging Face انجام می‌شود و فایل GGUF روی Drive می‌ماند.
- در نشست‌های بعدی Colab، همان فایل از Drive شناسایی می‌شود و دانلود چندگیگابایتی دوباره لازم نیست.
- اگر در پوشهٔ موقت Notebook قبلی مدل کامل وجود داشته باشد، Notebook جدید تلاش می‌کند آن را به Drive منتقل کند؛ در نتیجه ممکن است همان دانلود قبلی حفظ شود.
- پس از هر Runtime تازه، برنامه و وابستگی‌ها باید دوباره آماده شوند و مدل باید مجدداً در RAM/VRAM بارگذاری شود؛ این کار با دانلود دوبارهٔ وزن‌های مدل فرق دارد.

## مراحل اتصال

1. Notebook اختصاصی NavaAI را در حساب Google خودت باز کن.
2. از منوی Runtime گزینهٔ Change runtime type را بزن و GPU را انتخاب کن. وجود یا نوع GPU تضمین‌شده نیست.
3. سلول‌ها را به‌ترتیب اجرا کن. در اولین اجرا، دسترسی Google Drive را تأیید کن؛ مدل در مسیر `MyDrive/NavaAI/models` ذخیره خواهد شد.
4. با نام کاربری و رمز عبوری که خروجی Notebook نشان می‌دهد وارد رابط شو.
5. مدل GGUF را مطابق بخش بالا جست‌وجو، دانلود و اجرا کن.
6. وقتی وضعیت مدل Ready شد، بخش Connect apps را باز کن و گزینهٔ ساخت Cloudflare Quick Tunnel موقت را اجرا کن.
7. مقدارهای Base URL، API Key و Model ID را از همان بخش بردار.
8. در NavaAI → تنظیمات → اتصال هوش مصنوعی، گزینهٔ «مدل GGUF · ابری/محلی (Colab / llama.cpp)» را انتخاب کن و:
   - Base URL را در فیلد آدرس وارد کن؛ معمولاً به `/v1` ختم می‌شود.
   - Model ID را عیناً در فیلد نام مدل وارد کن.
   - API Key را در فیلد کلید قرار بده.
   - تنظیمات را ذخیره و اتصال را بررسی کن.
9. حالا پیام‌ها از NavaAI به مدل در Colab ارسال می‌شوند.

## نکتهٔ فنی دربارهٔ پاسخ‌دهی

Cloudflare Quick Tunnel از Server-Sent Events (SSE) پشتیبانی نمی‌کند. NavaAI این دامنه را تشخیص می‌دهد و برای آن `stream: false` می‌فرستد؛ بنابراین پاسخ پس از تکمیل یک‌جا ظاهر می‌شود، نه توکن‌به‌توکن. برای endpointهای دیگر OpenAI-compatible که SSE دارند، ارسال جریانی فعلی حفظ شده است.

## رایگان‌بودن و محدودیت‌ها

- این روش به endpoint پولی Hugging Face یا سرور اجاره‌ای نیاز ندارد.
- سهمیهٔ GPU رایگان Colab پویا است و در دسترس بودن GPU تضمین نمی‌شود. Google می‌گوید runtime رایگان ممکن است حداکثر تا 12 ساعت اجرا شود؛ ممکن است زودتر هم قطع شود.
- با پایان runtime یا قطع اتصال، URL تونل از کار می‌افتد. برای استفادهٔ دوباره باید Notebook را دوباره اجرا کنی و URL و کلید تازه را در NavaAI جایگزین کنی. فایل مدل در Google Drive باقی می‌ماند و برای همان مدل دوباره از Hugging Face دریافت نمی‌شود.
- این مسیر رایگان و موقت است، نه میزبانی دائمی 24/7.
- اگر سهمیهٔ رایگان Colab در دسترس نباشد، هیچ ارتقا یا پرداختی لازم نیست؛ فقط تا زمان در دسترس‌شدن دوبارهٔ GPU از سرویس ابری استفاده نکن.

## امنیت

- URL تونل و API Key را برای دیگران نفرست؛ هرکسی که هر دو را داشته باشد می‌تواند از GPU runtime تو استفاده کند.
- پس از پایان کار، ابتدا Quick Tunnel و سپس مدل را از بخش Monitor متوقف کن.
- کلید API را در GitHub، کد برنامه یا پیام عمومی قرار نده. آن را فقط در تنظیمات محلی NavaAI وارد کن.
- از این اتصال برای داده‌های محرمانه یا اطلاعات حساس استفاده نکن؛ runtime و تونل موقت‌اند و برای تولید/سرویس عمومی طراحی نشده‌اند.
- خروجی مدل Abliterated ممکن است بدون فیلترهای معمول، محتوای حساس یا نادرست بسازد. پاسخ‌ها را بررسی کن و محدودیت‌های قانونی و اخلاقی را رعایت کن.

## منابع

- Google Colab FAQ: https://research.google.com/colaboratory/faq.html
- Cloudflare Quick Tunnels: https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/
- llama.cpp server API: https://github.com/ggml-org/llama.cpp/tree/master/tools/server
- مدل Qwen3 Abliterated: https://huggingface.co/prithivMLmods/Qwen3-4B-2507-abliterated-GGUF
