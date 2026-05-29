import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { google } from "googleapis";
import * as chrono from "chrono-node";
import "dotenv/config";

// --- CONFIGURATION ---
const CALENDAR_ID = process.env.CALENDAR_ID;
const SCOPES = ["https://www.googleapis.com/auth/calendar"];
const TIMEZONE = "Asia/Kolkata";
const SLOT_DURATION = 30; // 30 minutes slots

// --- AUTHENTICATION & TRANSPORTER ---
const auth = new google.auth.GoogleAuth({
  keyFile: "./service-account.json",
  scopes: SCOPES,
});
const calendar = google.calendar({ version: "v3", auth });

const normalizeDate = (inputDate) => {
  // 1. Get the current time specifically in Asia/Kolkata
  const nowInIndia = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  
  // 2. Use 'nowInIndia' as the reference for relative dates like "upcoming friday"
  const parsedDate = chrono.parseDate(inputDate, nowInIndia, { forwardDate: true });

  if (!parsedDate) {
    const directDate = new Date(inputDate);
    if (!isNaN(directDate.getTime())) return directDate.toISOString().split('T')[0];
    throw new Error(`Could not understand date: "${inputDate}"`);
  }

  // 3. Ensure we don't accidentally jump to the next year prematurely
  const oneYearFromNow = new Date(nowInIndia);
  oneYearFromNow.setFullYear(nowInIndia.getFullYear() + 1);

  if (parsedDate > oneYearFromNow) {
     parsedDate.setFullYear(nowInIndia.getFullYear());
  }

  const year = parsedDate.getFullYear();
  const month = String(parsedDate.getMonth() + 1).padStart(2, '0');
  const day = String(parsedDate.getDate()).padStart(2, '0');
  
  const finalDate = `${year}-${month}-${day}`;
  console.log(`[DEBUG] Input: "${inputDate}" -> Normalized to: ${finalDate}`);
  return finalDate;
};

// --- TOOL 1: CHECK AVAILABILITY ---
export const checkAvailabilityTool = tool(
  async ({ date }) => {
    try {
      process.stdout.write(`\n>>> STARTING CALENDAR AVAILABILITY TOOL FOR DATE: ${date} <<<\n`);
      const formattedDate = normalizeDate(date);
      console.log(`[TOOL] Checking 30-min slots for ${formattedDate}...`);
 
      const timeMin = new Date(`${formattedDate}T00:00:00Z`).toISOString();
      const timeMax = new Date(`${formattedDate}T23:59:59Z`).toISOString();

      const response = await calendar.events.list({
        calendarId: CALENDAR_ID,
        timeMin: timeMin,
        timeMax: timeMax,
        singleEvents: true,
        orderBy: "startTime",
      });

      process.stdout.write(`✅ Found ${response.data.items.length} events for this day.\n`);
      const events = response.data.items;
      const busyTimes = events.map(event => ({
        start: new Date(event.start.dateTime || event.start.date),
        end: new Date(event.end.dateTime || event.end.date)
      }));

      const availableSlots = [];
      let currentSlot = new Date(`${formattedDate}T09:00:00`);
      const endOfDay = new Date(`${formattedDate}T17:00:00`);

      while (currentSlot < endOfDay) {
        const slotEnd = new Date(currentSlot.getTime() + SLOT_DURATION * 60 * 1000);
        const isBusy = busyTimes.some(busy => (currentSlot < busy.end && slotEnd > busy.start));

        if (!isBusy) {
          availableSlots.push(
            currentSlot.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
          );
        }
        currentSlot = slotEnd;
      }

      return availableSlots.length === 0
        ? "No slots available for this date."
        : `Available slots on ${formattedDate}: ${availableSlots.join(", ")}`;

    } catch (error) {
      console.error("Calendar Error:", error);
      return `Error: ${error.message}`;
    }
  },
  {
    name: "check_availability",
    description: "Check available 30-minute time slots for a specific date; you can check any date in the future.",
    schema: z.object({ 
        date: z.string().describe("Date like 'tomorrow' or '2026-05-20'; Date in YYYY-MM-DD format.") 
    }),
  }
);

// --- TOOL 2: BOOK APPOINTMENT ---
export const bookAppointmentTool = tool(
  async ({ date, time, email, name }) => {
    const DURATION_MINUTES = 30;

    try {
      process.stdout.write(`\n>>> STARTING CALENDAR BOOKING TOOL FOR: ${name} <<<\n`);
      const formattedDate = normalizeDate(date);
      let cleanTime = time.trim().toUpperCase();

      // 1. Convert "11:00 AM" or "2:30 PM" to 24-hour "HH:mm"
      if (cleanTime.includes("PM") || cleanTime.includes("AM")) {
        const [timePart, modifier] = cleanTime.split(" ");
        let [hours, minutes] = timePart.split(":");

        if (hours === "12") hours = "00";
        if (modifier === "PM") hours = parseInt(hours, 10) + 12;

        cleanTime = `${String(hours).padStart(2, '0')}:${minutes}`;
      }

      const startDateTime = `${formattedDate}T${cleanTime}:00`;
      const startDate = new Date(startDateTime);

      if (isNaN(startDate.getTime())) {
        throw new Error(`Invalid time calculation. Resulted in: ${startDateTime}`);
      }

      const endDate = new Date(startDate.getTime() + DURATION_MINUTES * 60 * 1000);

      console.log(`[CALENDAR] Attempting booking for ${name} (${email}) at ${startDateTime}`);

      const response = await calendar.events.insert({
        calendarId: CALENDAR_ID,
        resource: {
          summary: `Xverse Meeting: ${name || email}`,
          description: `Booked via Xverse AI Assistant. Contact: ${email}`,
          start: {
            dateTime: startDate.toISOString(),
            timeZone: TIMEZONE
          },
          end: {
            dateTime: endDate.toISOString(),
            timeZone: TIMEZONE
          },
          reminders: {
            useDefault: true
          }
        },
      });
      
      console.log(`✅ [CALENDAR] Success! Event ID: ${response.data.id}`);
      return `SUCCESS: Calendar event created. ID: ${response.data.id}. You must now call the email tool to send the formal confirmation.`;

    } catch (error) {
      console.error("❌ [CALENDAR ERROR]:", error.response?.data || error.message);

      if (error.code === 404) return "Error: Calendar ID not found. Check CALENDAR_ID in .env";
      if (error.code === 403) return "Error: Service account does not have permission to write to this calendar.";

      return `Failed to book calendar: ${error.message}`;
    }
  },
  {
    name: "book_appointment",
    description: "Creates a 30-minute event on the Google Calendar. Input requires date, time, email, and name.",
    schema: z.object({
      date: z.string().describe("Date of meeting (YYYY-MM-DD)"),
      time: z.string().describe("Time of meeting (e.g. '11:00 AM')"),
      email: z.string().email().describe("User's email address"),
      name: z.string().describe("User's full name"),
    }),
  }
);