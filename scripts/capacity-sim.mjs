#!/usr/bin/env node
// Capacity planning helper. It does not change limits or send mail.
const args = process.argv.slice(2);
const numberArg = (name, fallback) => {
  const index = args.indexOf(name);
  const value = Number(args[index + 1]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};
const scenarios = String((args.includes("--users") ? args[args.indexOf("--users") + 1] : "10,30,100"))
  .split(",").map(Number).filter((value) => value > 0);
const limits = {
  otpHour: numberArg("--otp-hour", 20),
  otpDay: numberArg("--otp-day", 90),
  inviteDay: numberArg("--invite-day", 300),
  inviteMailHour: numberArg("--invite-mail-hour", 60),
  resendDay: numberArg("--resend-day", 100)
};

console.log("scenario | otp accepted in first hour | otp accepted in 24h | invite mail in first hour | total mail/day | resend daily");
for (const users of scenarios) {
  const firstHour = Math.min(users, limits.otpHour);
  const day = Math.min(users, limits.otpDay);
  const inviteMail = Math.min(users, limits.inviteMailHour);
  const totalMail = users + Math.min(users, limits.otpDay);
  console.log(`${String(users).padStart(3)} users | ${String(firstHour).padStart(3)} | ${String(day).padStart(3)} | ` +
    `${String(inviteMail).padStart(3)} | ${String(totalMail).padStart(3)} | ${totalMail <= limits.resendDay ? "ok" : "over"}`);
}

console.log("\nConstraints used:");
console.log(`  OTP: ${limits.otpHour}/hour, ${limits.otpDay}/day`);
console.log(`  Invite email: ${limits.inviteMailHour}/hour`);
console.log(`  Invite add: ${limits.inviteDay}/day`);
console.log(`  Resend daily assumption: ${limits.resendDay} (set --resend-day to your plan)`);

console.log("\nFindings:");
for (const users of scenarios) {
  const notes = [];
  if (users > limits.otpHour) notes.push(`first-hour OTP capacity is ${limits.otpHour}; ${users - limits.otpHour} must wait`);
  if (users > limits.otpDay) notes.push(`daily OTP capacity is ${limits.otpDay}; ${users - limits.otpDay} cannot register that day`);
  if (users > limits.inviteMailHour) notes.push(`invite mail takes ${Math.ceil(users / limits.inviteMailHour)} hours`);
  if (users * 2 > limits.resendDay) notes.push(`combined mail ${users * 2} exceeds Resend daily ${limits.resendDay}`);
  console.log(`  ${users} users: ${notes.length ? notes.join("; ") : "fits current limits"}`);
}
