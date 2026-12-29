import { test, expect } from "@playwright/test";
const fixture = (uid, title) => ({
  name: uid + ".ics",
  mimeType: "text/calendar",
  buffer: Buffer.from(
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      "UID:" + uid,
      "SUMMARY:" + title,
      "DTSTART:20990614T233000Z",
      "DTEND:20990615T000000Z",
      "LOCATION:Club Room\\, Greenville\\, SC",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n"),
  ),
});
test("Multi-file import, navigation, search, edit, and save", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Import ICS" }).click();
  await page.getByLabel("Username").fill("owner");
  await page.getByLabel("Password").fill("test-only-login");
  await page.getByText("Create account").click();
  await page.getByRole("button", { name: "owner" }).click();
  await page.getByText("Add Google Calendar · Preview").click();
  const input = page.getByLabel("Google Calendar URL or ID");
  await input.fill(
    "https://calendar.google.com/calendar/embed?src=shows%40group.calendar.google.com",
  );
  await page.getByText("Preview calendar").click();
  await expect(
    page.getByText("shows@group.calendar.google.com", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(input).toHaveValue("");
  await page.goto("/");
  await page.getByRole("button", { name: "Import ICS" }).click();
  await page
    .locator("input[type=file]")
    .setInputFiles([fixture("one", "Brass"), fixture("two", "Piano")]);
  await page.getByText("Import files").click();
  await expect(page.locator(".show")).toHaveCount(2);
  await page.getByLabel("Close").click();
  await page.getByRole("searchbox").fill("Bras");
  await expect(page.locator(".show")).toHaveCount(1);
  await page.getByText("Details").click();
  await page.getByText("Edit show").click();
  await page.getByLabel("Band or artist").fill("The Horns");
  await page.getByText("Save changes").click();
  await expect(page.getByText(/The Horns/)).toBeVisible();
  await page.getByLabel("Save to my calendar").click();
  await page.getByLabel("Remove from my calendar").waitFor();
  await page.getByText("My Calendar").click();
  await expect(page.locator(".show")).toHaveCount(1);
  await page.getByText("Share my calendar").click();
  await expect(page.getByText("Copy link")).toBeVisible();
});
test("Mobile navigation and date picker", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/");
  await page.getByRole("button", { name: "Calendar", exact: true }).click();
  await page.getByRole("dialog").getByText("Today").click();
  await expect(page.locator(".chip")).toHaveCount(1);
  await page.getByLabel("Navigation").click();
  await page.getByText("Venues", { exact: true }).click();
  await expect(page).toHaveURL(/venues/);
  expect(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
  ).toBe(true);
});
