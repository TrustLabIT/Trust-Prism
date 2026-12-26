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

const category = (id) => CATEGORIES.find((c) => c.id === id) || null;

// The figures typed in from each platform's own statistics page
const NUMBERS = ["reach", "views", "likes", "shares", "saves", "clicks"];

module.exports = { PLATFORMS, CHANNELS, SENTIMENTS, RESPONSE_STATUSES, CATEGORIES, NUMBERS, category };
