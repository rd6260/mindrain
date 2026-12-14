# /// script
# requires-python = ">=3.12"
# dependencies = [
#     "dotenv>=0.9.9",
#     "requests>=2.34.2",
# ]
# ///
import os
import csv
import base64
import mimetypes
import requests
from dotenv import load_dotenv

load_dotenv()

USE_TEST_CSV = False
POSTMARK_API_KEY = os.getenv("POSTMARK_API_KEY")
TEST_CSV_FILE = "/home/senku/mr home/test.csv"
PROD_CSV_FILE = "/home/senku/mr home/COA College list FINALL.csv"
CSV_FILE = TEST_CSV_FILE if USE_TEST_CSV else PROD_CSV_FILE
ATTACHMENT_FILES = [
    "/home/senku/Downloads/IMG-20261213-WA0060.jpg",
    "/home/senku/Downloads/The Architecture of Play (Printable brief).pdf",
]
FROM_EMAIL = "Mind Rain <team@mindrain.org>"

# Placeholders: {name}, {designation}, {institution_name}, {state}
SUBJECT = ""
TEXT_BODY = """

"""
POSTMARK_BATCH_URL = "https://api.postmarkapp.com/email/batch"
EMAILS_PER_RUN = 5  # Number of emails to send at a time


def load_attachment(path):
    """Read and base64-encode a file for Postmark."""
    with open(path, "rb") as f:
        encoded = base64.b64encode(f.read()).decode("utf-8")
    content_type, _ = mimetypes.guess_type(path)
    return {
        "Name": os.path.basename(path),
        "Content": encoded,
        "ContentType": content_type or "application/octet-stream",
    }


def load_recipients(csv_path):
    """Parse CSV and return list of recipient dicts."""
    recipients = []
    with open(csv_path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        for row in reader:
            email = row.get("Email", "").strip()
            if not email:
                print(f"Skipping row with missing email: {row}")
                continue

            name = row.get("Name", "").strip()
            if not name:
                name = "Sir/Madam"

            recipients.append({
                "name": name,
                "designation": row.get("Designation", "").strip(),
                "institution_name": row.get("Institution", "").strip(),
                "state": row.get("State", "").strip(),
                "email": email,
            })
    return recipients


def build_messages(recipients, attachments):
    """Build the message list for the batch endpoint."""
    messages = []
    for r in recipients:
        messages.append({
            "From": FROM_EMAIL,
            "To": r["email"],
            "Subject": SUBJECT.format(**r),
            "ReplyTo": "team@mindrain.org",
            "TextBody": TEXT_BODY.format(**r),
            "Attachments": attachments
        })
    return messages


def send_batch(messages):
    """Send all messages via Postmark batch endpoint."""
    headers = {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "X-Postmark-Server-Token": POSTMARK_API_KEY,
    }

    print(f"Sending {len(messages)} emails via Postmark...")
    # exit()
    response = requests.post(POSTMARK_BATCH_URL, json=messages, headers=headers)

    if response.status_code == 200:
        results = response.json()
        sent = sum(1 for r in results if r.get("ErrorCode") == 0)
        failed = len(results) - sent
        print(f"Done. Sent: {sent} | Failed: {failed}")
        if failed > 0:
            for r in results:
                if r.get("ErrorCode") != 0:
                    print(f"  Failed → {r.get('To')}: {r.get('Message')}")
    else:
        print(f"Postmark API error {response.status_code}: {response.text}")


def main():
    # Validate env
    if not POSTMARK_API_KEY:
        raise ValueError("POSTMARK_API_KEY is not set in .env")
    if "TODO" in SUBJECT or "TODO" in TEXT_BODY:
        raise ValueError("Fill in SUBJECT and TEXT_BODY before sending")
    if not os.path.exists(CSV_FILE):
        raise FileNotFoundError(f"CSV file not found: {CSV_FILE}")
    for path in ATTACHMENT_FILES:
        if not os.path.exists(path):
            raise FileNotFoundError(f"Attachment not found: {path}")

    attachments = [load_attachment(path) for path in ATTACHMENT_FILES]
    recipients = load_recipients(CSV_FILE)

    if not recipients:
        print("No valid recipients found in CSV. Exiting.")
        return

    mode = "TEST" if USE_TEST_CSV else "PRODUCTION"
    print(f"[{mode}] Loaded {len(recipients)} recipients from {CSV_FILE}")
    print(f"Attachments: {', '.join(a['Name'] for a in attachments)}")

    # Send emails in chunks of EMAILS_PER_RUN
    BATCH_SIZE = 500  # Postmark batch limit per request
    for i in range(0, len(recipients), EMAILS_PER_RUN):
        run_chunk = recipients[i:i + EMAILS_PER_RUN]
        batch_num = i // EMAILS_PER_RUN + 1
        print(f"\n{'='*60}")
        print(f"  BATCH {batch_num} — {len(run_chunk)} email(s)")
        print(f"{'='*60}")
        for idx, r in enumerate(run_chunk, start=1):
            print(f"  {idx}. {r['name']}")
            print(f"     Email       : {r['email']}")
            print(f"     Designation : {r['designation'] or '—'}")
            print(f"     Institution : {r['institution_name'] or '—'}")
            print(f"     State       : {r['state'] or '—'}")
        print(f"{'-'*60}")
        # Further chunk by Postmark's API limit if needed
        for j in range(0, len(run_chunk), BATCH_SIZE):
            api_chunk = run_chunk[j:j + BATCH_SIZE]
            messages = build_messages(api_chunk, attachments)
            send_batch(messages)


if __name__ == "__main__":
    main()
