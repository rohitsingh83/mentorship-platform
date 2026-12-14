import { test, expect, type Browser, type Page } from "@playwright/test";

const stamp = Date.now();

async function signUp(browser: Browser, role: "mentor" | "student", name: string): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  if (process.env.E2E_DEBUG) page.on("console", (m) => console.log(`[${name}] ${m.type()}: ${m.text()}`));
  await page.goto("/signup");
  await page.getByRole("radio", { name: role === "mentor" ? "I'm a mentor" : "I'm a student" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(`${name.replace(/\W/g, "").toLowerCase()}-${stamp}@e2e.dev`);
  await page.getByLabel("Password").fill("secret123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  return page;
}

async function typeInEditor(page: Page, text: string) {
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.type(text);
}

const editorText = (page: Page) =>
  page.locator(".monaco-editor .view-lines").evaluate((el) => (el as HTMLElement).innerText.replace(/ /g, " "));

test("protected pages redirect to login", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
});

test("mentor and student run a full session: editor, chat, video, refresh, end", async ({ browser }) => {
  const mentor = await signUp(browser, "mentor", "Maya Mentor");
  const student = await signUp(browser, "student", "Sam Student");

  // Mentor creates a session
  await mentor.getByLabel("Title").fill("Two pointers");
  await mentor.getByLabel("Starting language").selectOption("python");
  await mentor.getByRole("button", { name: "Create session" }).click();
  await expect(mentor).toHaveURL(/\/session\//);
  const link = mentor.url();
  await expect(mentor.getByTestId("session-title")).toHaveText("Two pointers");
  await expect(mentor.getByText("Ready when you are")).toBeVisible();

  // Student opens the link and joins
  await student.goto(link);
  await student.getByRole("button", { name: "Join session" }).click();
  await expect(student.getByText("Waiting for your mentor")).toBeVisible();
  await expect(mentor.getByTestId("peer-presence")).toHaveText(/Sam Student is here/);

  // Mentor starts
  await mentor.getByRole("button", { name: "Start session" }).first().click();
  await expect(student.getByTestId("session-status")).toHaveText(/Live/);
  await expect(student.locator(".monaco-editor")).toBeVisible({ timeout: 30_000 });
  await expect(mentor.locator(".monaco-editor")).toBeVisible({ timeout: 30_000 });

  // Shared editor sync both ways
  await typeInEditor(mentor, "def solve(nums):");
  await expect.poll(() => editorText(student)).toContain("def solve(nums):");
  await student.locator(".monaco-editor .view-lines").click();
  await student.keyboard.press("Control+End");
  await student.keyboard.type("\n# student was here");
  await expect.poll(() => editorText(mentor)).toContain("# student was here");
  await expect(mentor.getByTestId("peer-cursor")).toContainText("Sam Student is on line");

  // Language change syncs
  await mentor.getByLabel("Language").selectOption("javascript");
  await expect(student.getByLabel("Language")).toHaveValue("javascript");

  // Chat both ways, with timestamps
  await student.getByLabel("Message").fill("Hi Maya!");
  await student.getByRole("button", { name: "Send" }).click();
  await expect(mentor.getByTestId("chat-list")).toContainText("Hi Maya!");
  await mentor.getByLabel("Message").fill("Hey Sam, let's start");
  await mentor.keyboard.press("Enter");
  await expect(student.getByTestId("chat-list")).toContainText("Hey Sam, let's start");
  await expect(student.getByTestId("chat-list")).toContainText("Maya Mentor started the session");

  // Video call connects (fake camera) and the remote video plays
  await expect(mentor.getByTestId("call-state")).toHaveAttribute("data-state", "connected", { timeout: 30_000 });
  await expect(student.getByTestId("call-state")).toHaveAttribute("data-state", "connected", { timeout: 30_000 });
  await expect
    .poll(() => student.getByTestId("remote-video").evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 20_000 })
    .toBeGreaterThan(0);

  // Mic toggle is shown to the other side
  await student.getByRole("button", { name: "Mute microphone" }).click();
  await expect(student.getByRole("button", { name: "Unmute microphone" })).toBeVisible();

  // Student refreshes mid-session: code, chat and the call come back
  await student.reload();
  await expect(student.locator(".monaco-editor")).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => editorText(student)).toContain("# student was here");
  await expect(student.getByTestId("chat-list")).toContainText("Hi Maya!");
  await expect(student.getByTestId("call-state")).toHaveAttribute("data-state", "connected", { timeout: 30_000 });
  await expect(mentor.getByTestId("call-state")).toHaveAttribute("data-state", "connected", { timeout: 30_000 });

  // Mentor ends the session; both see it
  mentor.once("dialog", (d) => d.accept());
  await mentor.getByRole("button", { name: "End session" }).click();
  await expect(mentor.getByRole("heading", { name: "Session ended" })).toBeVisible();
  await expect(student.getByRole("heading", { name: "Session ended" })).toBeVisible();

  // Summary shows the final code and the chat transcript
  await student.getByRole("button", { name: "View summary" }).click();
  await expect(student.getByTestId("final-code")).toContainText("# student was here");
  await expect(student.getByText("Chat transcript")).toBeVisible();
  await expect(student.getByText("Hi Maya!")).toBeVisible();

  // Dashboard shows it as ended
  await student.goto("/dashboard");
  await expect(student.getByTestId("session-list")).toContainText("Ended");
});

test("a second student can't take the seat", async ({ browser }) => {
  const mentor = await signUp(browser, "mentor", "M2");
  const s1 = await signUp(browser, "student", "S1");
  await mentor.getByRole("button", { name: "Create session" }).click();
  await expect(mentor).toHaveURL(/\/session\//);
  const link = mentor.url();
  await s1.goto(link);
  await s1.getByRole("button", { name: "Join session" }).click();
  await expect(s1.getByText("Waiting for your mentor")).toBeVisible();
  const ctx = await browser.newContext();
  const s2 = await ctx.newPage();
  await s2.goto("/signup");
  await s2.getByLabel("Name").fill("S2");
  await s2.getByLabel("Email").fill(`s2-${stamp}@e2e.dev`);
  await s2.getByLabel("Password").fill("secret123");
  await s2.getByRole("button", { name: "Create account" }).click();
  await expect(s2).toHaveURL(/\/dashboard/);
  await s2.goto(link);
  await expect(s2.getByText("Another student has already joined")).toBeVisible();
});
