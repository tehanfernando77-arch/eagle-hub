import { NextResponse } from "next/server";
import { S3Client, PutObjectCommand, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createClient } from "@supabase/supabase-js";

const r2 = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

async function verifyAdmin(request) {
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) return false;
  const token = authHeader.split(" ")[1];

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  const { data, error } = await supabase.auth.getUser(token);
  return !error && !!data?.user;
}

// Direct Upload එකට Presigned URL එකක් හැදීම
export async function POST(request) {
  try {
    const isAdmin = await verifyAdmin(request);
    if (!isAdmin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { fileName, fileType, folder = "uploads" } = await request.json();
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const key = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${safeName}`;

    const command = new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: key,
      ContentType: fileType,
    });

    const uploadUrl = await getSignedUrl(r2, command, { expiresIn: 3600 });
    const publicBase = process.env.R2_PUBLIC_URL?.replace(/\/$/, "");
    const publicUrl = `${publicBase}/${key}`;

    return NextResponse.json({ uploadUrl, key, publicUrl });
  } catch (err) {
    console.error("R2 POST Error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// Single හෝ Bulk Delete (R2 Storage එකෙන් Files අයින් කිරීම)
export async function DELETE(request) {
  try {
    const isAdmin = await verifyAdmin(request);
    if (!isAdmin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { keys } = await request.json();
    const validKeys = (keys || []).filter(Boolean);

    if (validKeys.length === 0) {
      return NextResponse.json({ success: true });
    }

    const command = new DeleteObjectsCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Delete: {
        Objects: validKeys.map((Key) => ({ Key })),
      },
    });

    await r2.send(command);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("R2 DELETE Error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
