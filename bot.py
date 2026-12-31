import os
import re
import time
import uuid
import asyncio
import boto3
from aiohttp import web
from telethon import TelegramClient, events, Button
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

# Thumbnail edit mode tracking
pending_thumb_edit = {}


async def update_custom_thumbnail(event, media_id):
    status_msg = await event.reply("🖼️ අලුත් Thumbnail එක Update කරමින් පවතී...")
    thumb_local = None
    try:
        os.makedirs("downloads", exist_ok=True)
        thumb_local = f"downloads/custom_thumb_{uuid.uuid4().hex}.jpg"
        thumb_key = f"thumbnails/{int(time.time())}_{uuid.uuid4().hex[:8]}.jpg"

        await event.download_media(file=thumb_local)
        s3.upload_file(
            thumb_local,
            R2_BUCKET_NAME,
            thumb_key,
            ExtraArgs={"ContentType": "image/jpeg"},
        )
        thumb_url = f"{R2_PUBLIC_URL}/{thumb_key}"

        supabase.table("media_items").update({
            "thumbnail_url": thumb_url,
            "thumbnail_key": thumb_key,
        }).eq("id", media_id).execute()

        await status_msg.edit(
            f"✅ **Thumbnail Updated Successfully!**\n"
            f"🆔 **ID:** `{media_id}`",
            buttons=[[Button.inline("🖼️ Change Thumbnail Again", data=f"edit_thumb:{media_id}".encode())]],
        )
    except Exception as e:
        await status_msg.edit(f"❌ **Thumbnail Error:** `{str(e)}`")
    finally:
        if thumb_local and os.path.exists(thumb_local):
            os.remove(thumb_local)


# Button click handler ("Change Thumbnail") - Fixed!
@bot.on(events.CallbackQuery())
async def handle_callback(event):
    if event.sender_id != ADMIN_ID:
        return

    data = event.data.decode("utf-8")
    if data.startswith("edit_thumb:"):
        media_id = data.split(":", 1)[1]
        pending_thumb_edit[ADMIN_ID] = media_id
        await event.answer("අලුත් Thumbnail Photo එක දැන් එවන්න!")
        await event.respond(
            f"📸 **Thumbnail Edit Mode**\n\n"
            f"🆔 **ID:** `{media_id}`\n"
            f"දැන් මේ Video එකට දාන්න ඕන අලුත් **Photo** එක මට එවන්න.\n"
            f"*(Cancel කරන්න ඕන නම් `/cancel` යවන්න)*"
        )


@bot.on(events.NewMessage(from_users=ADMIN_ID))
async def handle_media(event):
    text = (event.raw_text or "").strip()

    # /cancel command
    if text == "/cancel":
        if ADMIN_ID in pending_thumb_edit:
            pending_thumb_edit.pop(ADMIN_ID, None)
            await event.reply("❌ Thumbnail Edit Mode Cancel කළා.")
        else:
            await event.reply("දැනට Cancel කරන්න මුකුත් නැහැ.")
        return

    # 1. Button එක ඔබලා Thumbnail Edit Mode එකේ ඉන්නකොට Photo එකක් එව්වොත්
    if ADMIN_ID in pending_thumb_edit and event.photo:
        media_id = pending_thumb_edit.pop(ADMIN_ID)
        await update_custom_thumbnail(event, media_id)
        return

    # 2. Bot ගේ Uploaded message එකට කෙලින්ම Photo එකක් Reply කළොත්
    if event.is_reply and event.photo:
        reply_msg = await event.get_reply_message()
        if reply_msg and reply_msg.raw_text and "ID:" in reply_msg.raw_text:
            match = re.search(r"ID:\s*([a-zA-Z0-9-]+)", reply_msg.raw_text)
            if match:
                await update_custom_thumbnail(event, match.group(1))
                return

    # 3. /start command
    if not (event.video or event.photo):
        if text == "/start":
            await event.reply(
                "🦅 **Eagle Hub Auto-Uploader Ready!**\n\n"
                "• ඕනෑම Video එකක් හෝ Photo එකක් මට Forward කරන්න.\n"
                "• Videos වලට **Auto-Thumbnail** වැටෙනවා.\n"
                "• Thumbnail එක වෙනස් කරන්න ඕන නම් Upload වුණාම එන **🖼️ Change Thumbnail** බටන් එක ඔබන්න."
            )
        return

    # 4. Normal Video / Photo Upload
    status_msg = await event.reply("⏳ Telegram එකෙන් Download කරමින් පවතී...")
    file_path = None
    thumb_local = None

    try:
        is_video = bool(event.video)
        media_type = "video" if is_video else "photo"
        ext = ".mp4" if is_video else ".jpg"
        content_type = "video/mp4" if is_video else "image/jpeg"

        # Caption එක Title එක විදියට ගන්නවා
        title = text.split("\n")[0][:100] if text else f"Eagle Hub {media_type.title()} {int(time.time())}"
        description = text

        os.makedirs("downloads", exist_ok=True)
        unique_name = f"{media_type}s/{int(time.time())}_{uuid.uuid4().hex[:8]}{ext}"
        local_filename = f"downloads/{uuid.uuid4().hex}{ext}"

        file_path = await event.download_media(file=local_filename)
        file_size = os.path.getsize(file_path)

        await status_msg.edit("☁️ Cloudflare R2 එකට Upload කරමින් පවතී...")

        # Main Media Upload to R2
        s3.upload_file(
            file_path,
            R2_BUCKET_NAME,
            unique_name,
            ExtraArgs={"ContentType": content_type},
        )
        public_url = f"{R2_PUBLIC_URL}/{unique_name}"

        # Auto-Thumbnail for Videos
        thumbnail_url = public_url if not is_video else None
        thumbnail_key = unique_name if not is_video else None

        if is_video:
            thumb_local = f"downloads/thumb_{uuid.uuid4().hex}.jpg"
            downloaded_thumb = await event.download_media(file=thumb_local, thumb=-1)
            if downloaded_thumb and os.path.exists(downloaded_thumb):
                thumbnail_key = f"thumbnails/{int(time.time())}_{uuid.uuid4().hex[:8]}.jpg"
                s3.upload_file(
                    downloaded_thumb,
                    R2_BUCKET_NAME,
                    thumbnail_key,
                    ExtraArgs={"ContentType": "image/jpeg"},
                )
                thumbnail_url = f"{R2_PUBLIC_URL}/{thumbnail_key}"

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
            "thumbnail_url": thumbnail_url,
            "thumbnail_key": thumbnail_key,
            "file_size": file_size,
            "quality": "1080P",
            "status": "published",
        }
        res = supabase.table("media_items").insert(data).execute()
        media_id = res.data[0]["id"] if res.data else "N/A"

        size_mb = round(file_size / (1024 * 1024), 2)
        thumb_status = "✅ Auto Added" if thumbnail_url else "⚠️ None"
        buttons = [[Button.inline("🖼️ Change Thumbnail", data=f"edit_thumb:{media_id}".encode())]] if is_video else None

        await status_msg.edit(
            f"✅ **Uploaded to Eagle Hub!**\n\n"
            f"🎬 **Title:** {title}\n"
            f"📦 **Size:** {size_mb} MB\n"
            f"🖼️ **Thumbnail:** {thumb_status}\n"
            f"🆔 **ID:** `{media_id}`",
            buttons=buttons,
        )

    except Exception as e:
        await status_msg.edit(f"❌ **Error:** `{str(e)}`")

    finally:
        if file_path and os.path.exists(file_path):
            os.remove(file_path)
        if thumb_local and os.path.exists(thumb_local):
            os.remove(thumb_local)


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
