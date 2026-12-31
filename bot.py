import os
import time
import uuid
import asyncio
import boto3
from aiohttp import web
from telethon import TelegramClient, events
from supabase import create_client

# Environment Variables
API_ID = int(os.environ.get("API_ID"))
API_HASH = os.environ.get("API_HASH")
BOT_TOKEN = os.environ.get("BOT_TOKEN")
ADMIN_ID = int(os.environ.get("ADMIN_ID"))

R2_ENDPOINT = os.environ.get("R2_ENDPOINT")
R2_ACCESS_KEY_ID = os.environ.get("R2_ACCESS_KEY_ID")
R2_SECRET_ACCESS_KEY = os.environ.get("R2_SECRET_ACCESS_KEY")
R2_BUCKET_NAME = os.environ.get("R2_BUCKET_NAME")
R2_PUBLIC_URL = os.environ.get("R2_PUBLIC_URL").rstrip("/")

SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY")

# Initialize R2 & Supabase
s3 = boto3.client(
    "s3",
    endpoint_url=R2_ENDPOINT,
    aws_access_key_id=R2_ACCESS_KEY_ID,
    aws_secret_access_key=R2_SECRET_ACCESS_KEY,
    region_name="auto",
)
supabase = create_client(SUPABASE_URL, SUPABASE_KEY)

# Initialize Telethon Bot
bot = TelegramClient("bot_session", API_ID, API_HASH)


@bot.on(events.NewMessage(from_users=ADMIN_ID))
async def handle_media(event):
    if not (event.video or event.photo):
        if event.raw_text == "/start":
            await event.reply("🦅 **Eagle Hub Auto-Uploader Ready!**\n\nඕනෑම Video එකක් හෝ Photo එකක් මට Forward කරන්න.")
        return

    status_msg = await event.reply("⏳ Telegram එකෙන් Download කරමින් පවතී...")
    file_path = None

    try:
        is_video = bool(event.video)
        media_type = "video" if is_video else "photo"
        ext = ".mp4" if is_video else ".jpg"
        content_type = "video/mp4" if is_video else "image/jpeg"

        # Caption එක Title එක විදියට ගන්නවා
        caption = (event.raw_text or "").strip()
        title = caption.split("\n")[0][:100] if caption else f"Eagle Hub {media_type.title()} {int(time.time())}"
        description = caption

        # Temp folder එකට Download කරනවා
        os.makedirs("downloads", exist_ok=True)
        unique_name = f"{media_type}s/{int(time.time())}_{uuid.uuid4().hex[:8]}{ext}"
        local_filename = f"downloads/{uuid.uuid4().hex}{ext}"

        file_path = await event.download_media(file=local_filename)
        file_size = os.path.getsize(file_path)

        await status_msg.edit("☁️ Cloudflare R2 එකට Upload කරමින් පවතී...")

        # Cloudflare R2 Upload
        s3.upload_file(
            file_path,
            R2_BUCKET_NAME,
            unique_name,
            ExtraArgs={"ContentType": content_type},
        )
        public_url = f"{R2_PUBLIC_URL}/{unique_name}"

        await status_msg.edit("💾 Eagle Hub Database එකට Save කරමින් පවතී...")

        # Supabase Save
        data = {
            "title": title,
            "description": description,
            "media_type": media_type,
            "type": media_type,
            "file_url": public_url,
            "url": public_url,
            "media_url": public_url,
            "media_key": unique_name,
            "r2_key": unique_name,
            "thumbnail_url": public_url if not is_video else None,
            "file_size": file_size,
            "quality": "1080P",
            "status": "published",
        }
        supabase.table("media_items").insert(data).execute()

        size_mb = round(file_size / (1024 * 1024), 2)
        await status_msg.edit(
            f"✅ **Uploaded to Eagle Hub!**\n\n"
            f"🎬 **Title:** {title}\n"
            f"📦 **Size:** {size_mb} MB\n"
            f"📁 **Type:** {media_type.upper()}"
        )

    except Exception as e:
        await status_msg.edit(f"❌ **Error:** `{str(e)}`")

    finally:
        # Temp file එක මකලා Storage free කරනවා
        if file_path and os.path.exists(file_path):
            os.remove(file_path)


# Render එකේ 24/7 දුවන්න පොඩි Web Server එකක්
async def health_check(request):
    return web.Response(text="Eagle Hub Telegram Bot is Running!")


async def main():
    app = web.Application()
    app.router.add_get("/", health_check)
    runner = web.AppRunner(app)
    await runner.setup()
    port = int(os.environ.get("PORT", 10000))
    site = web.TCPSite(runner, "0.0.0.0", port)
    await site.start()

    await bot.start(bot_token=BOT_TOKEN)
    print("Bot is running...")
    await bot.run_until_disconnected()


if __name__ == "__main__":
    asyncio.run(main())
