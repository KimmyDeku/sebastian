// Which chat messages Sebastian handles in a live session (doing something), versus a normal reply.
const DO = /\b(book|reserve|order|buy|purchase|find|search|look (for|up)|check|compare|get me|get a|research|track down|add .{0,40}\b(to )?(my )?(calendar|diary|schedule)|schedule|put .{0,30} in (my )?(calendar|diary)|fill (in|out)|apply|sign me up|plan)\b/i;
const THINGS = /\b(flights?|fly|plane|airline|tickets?|hotels?|lodges?|stays?|accommodation|airbnb|room|table|restaurant|reservation|recipes?|cook|dish|meal|ingredients|car hire|car rental|rental car|taxi|bus|train|ferry|tour|attraction|museum|concert|event|calendar|diary|appointment|meeting|dentist|doctor|clinic|pharmacy|deliver(y)?|product|price|deal|visa|insurance|trip|itinerary|holiday|vacation)\b/i;
// Live facts from the web: Sebastian looks them up in the browser rather than guessing.
const LOOKUP = /\b(search (for|the web|online)|look ?(it )?up|google (it|for)?|weather (in|for|today|tomorrow|this)|exchange rate|how much (is|are|does|do|would)|price of|cost of|opening hours|(is|are) .{1,40} open (now|today|on)|reviews? (of|for)|latest .{0,30}(news|price|score|results?|rates?)|who won|near me|nearby)\b/i;
const ASK_ONLY = /^(what|why|how|who|when|is|are|can you explain|tell me about|define|explain)\b/i;

// Buying or booking anything at all is a task, whatever the thing is ("buy shoes on amazon").
const COMMERCE = /\b(book|reserve|order|buy|purchase|shop for|get me|rent|hire)\b/i;
// General requests to get something done.
const REQUEST = /\b(i want|i need|i'?d like|help me (find|get|book|buy|plan|choose|pick|compare)|(can|could|would) you (please )?(find|get|book|buy|order|check|plan|look|search|compare|reserve|arrange|sort out)|get me|show me|where can i|find me|recommend)\b/i;
// Things that are just a reply: small talk, writing, explaining.
const CHAT_ONLY = /^(hi|hello|hey|thanks|thank you|good (morning|afternoon|evening|night)|how are you)\b|\b(explain|define|meaning of|write|draft|compose|translate|summari[sz]e|rewrite|poem|story|joke|essay|code|debug|calculate|what do you think)\b/i;

export function wantsSession(text: string): boolean {
  const t = String(text || "").trim();
  if (t.length < 8 || t.length > 600) return false;
  if (LOOKUP.test(t)) return true;
  if (CHAT_ONLY.test(t) && !COMMERCE.test(t)) return false;
  if (COMMERCE.test(t) && !/^(what|why|how) /i.test(t)) return true;
  if (REQUEST.test(t)) return true;
  if (ASK_ONLY.test(t) && !/\b(book|find|search|reserve|add)\b/i.test(t)) return false;
  return DO.test(t) && THINGS.test(t);
}
