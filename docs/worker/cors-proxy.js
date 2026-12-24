// Cloudflare Worker: 마피아42 리플레이 CORS 프록시 (선택 사항)
// 배포 후 웹 앱 설정의 "프록시 URL"에 https://<worker>.workers.dev/?url= 를 입력하세요.
const ALLOWED = [
  "o2zj8uijbj.execute-api.ap-northeast-2.amazonaws.com",
  "lwlexm3imq2lvqcst4kjr6322u0acknn.lambda-url.us-east-1.on.aws",
  "tmypkh5un3yriyvto7qrbenl7a0jvyje.lambda-url.me-south-1.on.aws",
  "uqnenskmsmv4hl3fivzxnqe4ay0fyuke.lambda-url.ap-northeast-1.on.aws",
  "aqxjqczzmryk225l25muuwfjai0dkfdq.lambda-url.ap-southeast-1.on.aws",
];
export default {
  async fetch(req) {
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    const target = new URL(req.url).searchParams.get("url");
    let u;
    try { u = new URL(target); } catch { return new Response("bad url", { status: 400, headers: cors }); }
    if (u.protocol !== "https:" || !ALLOWED.includes(u.hostname)) return new Response("forbidden", { status: 403, headers: cors });
    const r = await fetch(u.toString());
    return new Response(r.body, { status: r.status, headers: { ...cors, "Content-Type": r.headers.get("Content-Type") || "text/html" } });
  },
};
