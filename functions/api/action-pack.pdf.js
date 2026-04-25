import { renderActionPackPdf } from "../../src/pdf-action-pack.js";

const MAX_BODY_BYTES = 4 * 1024 * 1024;

export const onRequestPost = async ({ request }) => {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return new Response("Request body too large", { status: 413 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  let pdfBytes;
  try {
    pdfBytes = await renderActionPackPdf(payload);
  } catch (error) {
    return new Response(`Server error: ${error.message}`, { status: 500 });
  }

  return new Response(pdfBytes, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="schuldenvrij-action-pack.pdf"',
      "Content-Length": String(pdfBytes.length)
    }
  });
};

export const onRequest = ({ request }) => {
  if (request.method === "POST") return onRequestPost({ request });
  return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
};
