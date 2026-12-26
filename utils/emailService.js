
const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";

// SEND EMAIL THROUGH BREVO
async function sendEmail({ to, subject, htmlContent, textContent }) {
    try {
        if (!process.env.BREVO_API_KEY) {
            throw new Error("Brevo API key is missing.");
        }

        if (!process.env.BREVO_SENDER_EMAIL) {
            throw new Error("Brevo sender email is missing.");
        }

        const response = await fetch(BREVO_API_URL, {
            method: "POST",
            headers: {
                "accept": "application/json",
                "api-key": process.env.BREVO_API_KEY,
                "content-type": "application/json"
            },
            body: JSON.stringify({
                sender: {
                    name: "GREENBRO AGRO",
                    email: process.env.BREVO_SENDER_EMAIL
                },
                to: [
                    {
                        email: to
                    }
                ],
                subject,
                htmlContent,
                textContent
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message || "Brevo failed to send the email."
            );
        }

        console.log("Email sent successfully:", result.messageId);

        return {
            success: true,
            messageId: result.messageId
        };

    } catch (error) {
        console.error("Email sending error:", error.message);

        return {
            success: false,
            message: error.message
        };
    }
}

module.exports = sendEmail;
