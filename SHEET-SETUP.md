# Google Sheet backup — setup (about 10 minutes)

Test with your own Google account first. Later, do the same steps in a Sheet your uncle creates and shares with you as Editor.

## 1. Create the Sheet and add the script
1. Go to sheets.google.com and create a blank sheet. Name it **EGV Orders**.
2. Menu **Extensions → Apps Script**. A code editor opens.
3. Delete the sample code, then paste the whole of **Code.gs**.
4. On the line `const SECRET = 'CHANGE-ME-...'`, replace the text with your own long random text, for example `egv-7Kq2-ganapathy-91xz`. Keep the quotes.
5. (Optional) For the evening email, put the address in `SUMMARY_EMAIL_TO`, e.g. `'uncle@gmail.com'`.
6. Click the save icon (💾).

## 2. Deploy it as a web app
1. Click **Deploy → New deployment**.
2. Click the gear next to "Select type" → **Web app**.
3. Description: `EGV orders`. Execute as: **Me**. Who has access: **Anyone**.
4. Click **Deploy**, then **Authorize access**, choose your Google account.
5. Google shows "Google hasn't verified this app" (normal for your own script): click **Advanced → Go to EGV Orders (unsafe) → Allow**.
6. Copy the **Web app URL** (ends with `/exec`).

"Anyone" only means the URL can be reached. Without the secret key the script refuses to read or write anything.

## 3. Connect the app
1. In the app: **Settings → Google Sheet backup**.
2. Paste the Web app URL and type the same secret key.
3. Tap **Test connection**. It should say `Connected to "EGV Orders"`.
4. Tap **Save settings**. The top bar shows `Sheet: saved ✓`.
5. To copy orders printed before you connected: tap **Send past orders to Sheet** (duplicates are skipped).

The **Orders** and **Daily Summary** tabs are created on the first connection.

## 4. (Optional) Evening summary email
In the Apps Script editor, choose `setupDailyEmail` in the function list at the top and click **Run** once. A summary email goes out every day around 10 PM.

## If you change the script later
**Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy.** The URL stays the same.

## Moving it to your uncle
Uncle creates a blank sheet → Share → your Gmail as **Editor**. You repeat steps 1–3 in his sheet and put the new URL in the app. The data then lives in his account.

Keep Code.gs with your secret out of GitHub.
