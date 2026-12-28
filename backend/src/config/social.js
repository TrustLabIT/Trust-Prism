// Fixed lists for the Social Media pages (posts made from Live assets, and what people said back).

const PLATFORMS = ["Instagram", "Facebook", "YouTube", "LinkedIn", "WhatsApp", "Google Business"];
const CHANNELS = ["Comment", "Direct message", "Story reply", "WhatsApp", "Phone call", "Google review", "Walk-in"];
const SENTIMENTS = ["Positive", "Neutral", "Negative"];
const RESPONSE_STATUSES = ["Open", "Replied", "Booked", "Closed", "Spam"];

// `replyIn`: minutes allowed for the first reply (0 = no reply needed).
// `team`: who should handle it. Shown to the user only; nothing is sent to those systems.
const CATEGORIES = [
  { id: "booking", name: "Booking / home collection", replyIn: 15, team: "CRM desk (TrustCare)" },
  { id: "price", name: "Price / package enquiry", replyIn: 30, team: "CRM desk (TrustCare)" },
  { id: "info", name: "Test information", replyIn: 60, team: "CRM desk (TrustCare)" },
  { id: "report", name: "Report query", replyIn: 30, team: "CRM desk (TrustCare)" },
  { id: "complaint", name: "Complaint", replyIn: 15, team: "Customer support (Trust CSD)" },
  { id: "appreciation", name: "Appreciation / testimonial", replyIn: 240, team: "Marketing" },
  { id: "corporate", name: "Corporate enquiry", replyIn: 60, team: "Sales (Sales Pulse 365)" },
  { id: "franchise", name: "Franchise / centre enquiry", replyIn: 60, team: "Sales (Sales Pulse 365)" },
  { id: "careers", name: "Job enquiry", replyIn: 480, team: "HR (PACE)" },
  { id: "medical", name: "Medical advice asked", replyIn: 60, team: "Marketing: ask them to consult a doctor" },
  { id: "general", name: "General reaction", replyIn: 0, team: "" },
];

// What someone writes when they may buy. An enquiry of LEADS that got a reply is a lead.
const LEADS = ["booking", "price", "corporate", "franchise"];
const ENQUIRIES = [...LEADS, "info"];

const category = (id) => CATEGORIES.find((c) => c.id === id) || null;

// A first guess for a comment that came in by itself; the team can change it.
// Order matters: a complaint about a report is a complaint.
const WORDS = [
  ["complaint", /\b(worst|bad service|bad experience|complain\w*|refund|cheat\w*|fraud|rude|pathetic|not received|no response|wrong report|very late|delayed?)\b/i],
  ["careers", /\b(jobs?|vacanc\w+|hiring|resume|cv|career)\b/i],
  ["franchise", /\b(franchise\w*|collection cent(er|re) (open|start)\w*|partnership)\b/i],
  ["corporate", /\b(corporate|tie[ -]?up|employees)\b/i],
  ["price", /\b(price|cost|rate|charges?|how much|kitna|entha|offer|discount|package)\b|₹/i],
  ["booking", /\b(book|booking|appointment|home (collection|sample|visit)|slot)\b/i],
  ["report", /\b(my reports?|reports? (status|not|when)|results?)\b/i],
  ["appreciation", /\b(thanks?|thank you|great|excellent|good (job|work|service)|awesome|best|congrat\w*|superb|nice)\b|[👍👏❤🙏🔥😍]/iu],
  ["info", /\?|\b(where|timings?|address|location|contact|phone|number|fasting|details)\b/i],
];
const guessCategory = (text) => (WORDS.find(([, rx]) => rx.test(text)) || ["general"])[0];

// The figures typed in from each platform's own statistics page, or read from Meta
const NUMBERS = ["reach", "views", "likes", "shares", "saves", "clicks"];

module.exports = { PLATFORMS, CHANNELS, SENTIMENTS, RESPONSE_STATUSES, CATEGORIES, NUMBERS, LEADS, ENQUIRIES, category, guessCategory };
