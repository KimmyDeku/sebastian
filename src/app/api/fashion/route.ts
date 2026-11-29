import { gated } from "@/lib/server/paywall";
import { claudeJSON, errorResponse, SEBASTIAN_CORE } from "@/lib/server/ai";
import { socialLinks, unsplashImages, youtubeShorts } from "@/lib/server/media";

export const runtime = "nodejs";
export const maxDuration = 45;

async function handlePOST(req: Request) {
  try {
    const a = await req.json();
    const skin = a.type === "skincare";
    const r = await claudeJSON<any>(`${SEBASTIAN_CORE}\nRole: a stylist, hair artist and colour consultant${skin ? ", plus skincare educator (not a doctor — never diagnose)" : ""}.`,
      `Create ${skin ? "a skincare routine and 4 inspiration looks" : "6 inspiration looks"} for: type=${a.type}, occasion=${a.occasion}, gender=${a.gender}, age=${a.age}, describes self as=${a.heritage}${skin ? `, skin type=${a.skinType}, concerns=${(a.concerns || []).join(", ")}, sensitivity=${a.sensitive}` : ""}. Notes: ${a.notes || "none"}.
Colours must flatter the stated complexion. Return {"intro":"1-2 sentences","looks":[{"title","description","palette":["#hex","#hex","#hex"],"pieces":[3-5 items],"searchQuery":"short query for reels/pins"}]${skin ? `,"routine":{"morning":[steps],"evening":[steps],"weekly":[steps],"ingredientsToLookFor":[...],"avoid":[...]}` : ""}}`, 3500);
    const looks = await Promise.all((r.looks || []).map(async (l: any, i: number) => {
      const [videos, images] = await Promise.all([
        youtubeShorts(l.searchQuery, 2).catch(() => null),
        unsplashImages(l.searchQuery, 3).catch(() => null),
      ]);
      return { ...l, id: "look_" + i, videos, images, links: socialLinks(l.searchQuery) };
    }));
    return Response.json({ ok: true, ...r, looks, providers: { youtube: !!process.env.YOUTUBE_API_KEY, images: !!process.env.UNSPLASH_ACCESS_KEY } });
  } catch (e) { return errorResponse(e); }
}

// Paywall: uses one free allowance (CLAUDE.md 22). Admins and premium users go straight through.
export const POST = gated("fashion", handlePOST);
