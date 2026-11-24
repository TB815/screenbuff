// Reads the newest sign-in code sent to EMAIL from Mailpit, the local Supabase stack's fake
// inbox. Maestro runs this on the computer (not the phone) through `runScript`, with its own
// helpers: http.get, json and output. The flow reads the code as ${output.code}.
var mailpit =
  typeof MAILPIT_URL !== "undefined" && MAILPIT_URL ? MAILPIT_URL : "http://127.0.0.1:54324";
var search = mailpit + "/api/v1/search?query=" + encodeURIComponent('to:"' + EMAIL + '"');

// The email can take a moment to arrive, so ask a few times before giving up.
var found = null;
for (var attempt = 0; attempt < 50 && !found; attempt++) {
  var messages = json(http.get(search).body).messages;
  if (messages && messages.length > 0) found = messages[0]; // newest first
}
if (!found) throw new Error("No sign-in email reached " + EMAIL + ".");

var message = json(http.get(mailpit + "/api/v1/message/" + found.ID).body);
var match = /\b(\d{6})\b/.exec(message.Text + "\n" + message.HTML);
if (!match) throw new Error("The sign-in email had no 6-digit code in it.");
output.code = match[1];
