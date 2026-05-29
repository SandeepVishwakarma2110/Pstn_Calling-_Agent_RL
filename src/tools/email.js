import { tool } from "@langchain/core/tools";
import nodemailer from "nodemailer";
import { z } from "zod";
import "dotenv/config"; // Equivalent to require("dotenv").config()

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

export const sendMeetingEmailTool = tool(
  async ({ userName, userEmail, date, time }) => {
    const managerEmail = "misra.amit1@gmail.com";

    const mailOptions = {
      from: `"Xverse Assistant" <${process.env.EMAIL_USER}>`,
      to: `${userEmail}, ${managerEmail}`,
      subject: `✅ Meeting Confirmed: ${userName} x Xverse`,
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6;">
          <h2>Meeting Confirmation</h2>
          <p>Hi <strong>${userName}</strong>,</p>
          <p>Your meeting with Xverse Technologies has been successfully scheduled.</p>
          <hr />
          <p>📅 <strong>Date:</strong> ${date}</p>
          <p>🕒 <strong>Time:</strong> ${time} (Asia/Kolkata)</p>
          <p>📍 <strong>Platform:</strong> Google Meet (Link in Calendar Invite)</p>
          <hr />
          <p>We look forward to discussing your AI requirements.</p>
          <p>Best Regards,<br><strong>Ansh</strong><br>Xverse Technologies</p>
        </div>
      `,
    };

    try {
      await transporter.sendMail(mailOptions);
      return `SUCCESS: Confirmation email sent to ${userEmail}`;
    } catch (e) {
      console.error("Email Error:", e);
      return "FAILURE: Could not send confirmation email.";
    }
  },
  {
    name: "send_meeting_email",
    description: "Sends a professional confirmation email to the user and manager with specific date and time.",
    schema: z.object({
      userName: z.string().describe("The name of the user"),
      userEmail: z.string().email().describe("The user's email address"),
      date: z.string().describe("The confirmed date of the meeting"),
      time: z.string().describe("The confirmed time of the meeting"),
    }),
  }
);