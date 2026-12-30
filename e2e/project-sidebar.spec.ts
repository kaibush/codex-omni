import { expect, test, type Page } from "@playwright/test";
import { apiJson, createChatSession, ensureWorkspace } from "./helpers";

function workspaceView(page: Page, name: string) {
  return page
    .getByRole("group", { name: "工作区视图", exact: true })
    .getByRole("button", { name, exact: true });
}

function emptyChatHeading(page: Page) {
  return page.getByRole("heading", { level: 2 }).filter({ hasText: "选择对话继续工作" });
}

async function fixture(page: Page) {
  await ensureWorkspace(page);
  const current = await createChatSession(page);
  const other = await createChatSession(page);
  for (const [item, name, title] of [
    [current, "当前工程", "保留当前对话"],
    [other, "浏览工程", "另一个工程的对话"]
  ] as const) {
    item.project.name = `${name} ${item.project.id}`;
    await apiJson(page.request, `/api/projects/${item.project.id}`, {
      method: "PUT",
      csrf: item.csrf,
      data: { name: item.project.name }
    });
    await apiJson(page.request, `/api/sessions/${item.session.id}`, {
      method: "PUT",
      csrf: item.csrf,
      data: { title }
    });
  }
  const currentPath = `/projects/${current.project.id}/sessions/${current.session.id}`;
  await page.goto(currentPath);
  await expect(page.locator(".composer-shell textarea")).toBeVisible();
  const sidebar = page.locator(".workspace-sidebar");
  const currentProject = sidebar.locator(`[data-project-id="${current.project.id}"]`);
  const otherProject = sidebar.locator(`[data-project-id="${other.project.id}"]`);
  return { current, other, currentPath, sidebar, currentProject, otherProject };
}

test("starts chats from home and reuses the default project only after confirmation", async ({
  page
}) => {
  await ensureWorkspace(page);
  const sidebar = page.locator(".workspace-sidebar");
  const newChat = sidebar.getByRole("button", { name: "新建对话", exact: true });
  const dialog = page.getByRole("dialog", { name: "新建对话", exact: true });
  const picker = dialog.getByRole("combobox", { name: "新建对话项目" });
  const projects = () =>
    apiJson<Array<{ id: string; isDefault?: boolean; displayPath: string }>>(
      page.request,
      "/api/projects"
    );
  const before = await projects();
  await newChat.click();
  await expect(picker).toContainText("默认项目");
  await dialog.getByRole("button", { name: "取消" }).click();
  expect(await projects()).toEqual(before);

  await sidebar.getByRole("button", { name: "折叠项目侧栏" }).click();
  await newChat.click();
  await dialog.getByRole("button", { name: "开始全新对话" }).click();
  await expect(page.locator(".composer-shell textarea")).toBeVisible();
  const defaults = (await projects()).filter((project) => project.isDefault);
  expect(defaults).toHaveLength(1);
  const project = defaults[0]!;
  expect(project.displayPath).toMatch(/\/default-project$/);
  const first = new URL(page.url()).pathname;
  expect(first).toContain(`/projects/${project.id}/sessions/`);
  const { csrfToken } = await apiJson<{ csrfToken: string }>(page.request, "/api/auth/session");
  await apiJson(page.request, `/api/sessions/${first.split("/").at(-1)}`, {
    method: "PUT",
    csrf: csrfToken,
    data: { title: "默认项目里的对话" }
  });
  await page.route("**/api/runs/recent-sessions*", (route) => route.fulfill({ json: [] }));
  await page.goto("/");
  await page.getByRole("button", { name: "开始对话", exact: true }).click();
  await expect(picker).toContainText(project.displayPath);
  await expect(dialog.getByRole("button", { name: /默认项目里的对话/ })).toBeVisible();
  await dialog.getByRole("button", { name: "开始全新对话" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${project.id}/sessions/[^/]+$`));
  expect(new URL(page.url()).pathname).not.toBe(first);
  expect((await projects()).filter((entry) => entry.isDefault).map((entry) => entry.id)).toEqual([
    project.id
  ]);
});

test("switches the new chat project and its history without leaving the draft until confirmed", async ({
  page
}) => {
  const { current, other, currentPath, sidebar } = await fixture(page);
  const composer = page.locator(".composer-shell textarea");
  await composer.fill("留在原项目的草稿");
  const newChat = sidebar.getByRole("button", { name: "新建对话", exact: true });
  const dialog = page.getByRole("dialog", { name: "新建对话", exact: true });
  const picker = dialog.getByRole("combobox", { name: "新建对话项目" });
  const switchProject = async () => {
    await picker.click();
    await page.getByRole("option").filter({ hasText: other.directory }).click();
    await expect(picker).toContainText(other.project.name);
    await expect(picker).toContainText(other.directory);
  };
  await newChat.click();
  await expect(picker).toContainText(current.project.name);
  const search = dialog.getByPlaceholder("搜索历史对话");
  await search.fill("保留");
  await dialog.getByRole("button", { name: /保留当前对话/ }).click();
  await switchProject();
  await expect(search).toHaveValue("");
  await expect(dialog.getByRole("button", { name: /保留当前对话/ })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /另一个工程的对话/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "开始全新对话" })).toBeEnabled();
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(page).toHaveURL(new RegExp(`${currentPath}$`));
  await expect(composer).toHaveValue("留在原项目的草稿");

  await newChat.click();
  await expect(picker).toContainText(current.project.name);
  await switchProject();
  await dialog.getByRole("button", { name: "开始全新对话" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${other.project.id}/sessions/[^/]+$`));
  await expect(composer).toHaveValue("");
  await page.goto("/");
  await expect(newChat).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog", { name: "搜索" }).getByText("新建对话", { exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await switchProject();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.getByRole("button", { name: /另一个工程的对话/ }).click();
  await dialog.getByRole("button", { name: "带入上下文并开始" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${other.project.id}/sessions/[^/]+$`));
  await expect(sidebar).toHaveCount(0);
  const id = new URL(page.url()).pathname.split("/").at(-1);
  const detail = await apiJson<{ session: { parentSessionId: string } }>(
    page.request,
    `/api/sessions/${id}`
  );
  expect(detail.session.parentSessionId).toBe(other.session.id);
});

for (const mobile of [false, true]) {
  test(`browses projects without leaving the conversation on ${mobile ? "mobile" : "desktop"}`, async ({
    page
  }, testInfo) => {
    const { current, other, currentPath, sidebar, currentProject, otherProject } =
      await fixture(page);
    const composer = page.locator(".composer-shell textarea");
    await composer.fill("尚未发送的内容要保留");
    if (mobile) await page.setViewportSize({ width: 390, height: 844 });

    const sessionReads: string[] = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith(`/api/sessions/${other.session.id}`)) sessionReads.push(path);
    });
    await currentProject
      .getByRole("button", { name: `展开 ${current.project.name}`, exact: true })
      .click();
    await otherProject
      .getByRole("button", { name: `展开 ${other.project.name}`, exact: true })
      .click();
    await expect(currentProject.getByTitle("保留当前对话", { exact: true })).toBeVisible();
    await expect(otherProject.getByTitle("另一个工程的对话", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${currentPath}$`));
    await expect(composer).toHaveValue("尚未发送的内容要保留");
    await expect(currentProject.locator(".project-row")).toHaveClass(/is-current-project/);
    await expect(otherProject.locator(".project-row")).not.toHaveClass(/is-current-project/);
    expect(sessionReads).toEqual([]);

    await otherProject
      .getByRole("button", { name: `折叠 ${other.project.name}`, exact: true })
      .click();
    await expect(otherProject.getByRole("group")).toHaveCount(0);
    await expect(currentProject.getByTitle("保留当前对话", { exact: true })).toBeVisible();
    await otherProject
      .getByRole("button", { name: `展开 ${other.project.name}`, exact: true })
      .click();
    await expect(otherProject.getByTitle("另一个工程的对话", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${currentPath}$`));

    if (mobile) {
      await expect(page.getByRole("button", { name: "关闭项目侧栏", exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390
      );
    } else {
      await sidebar.getByRole("button", { name: "折叠项目侧栏", exact: true }).click();
      const icon = sidebar.getByRole("button", { name: other.project.name, exact: true });
      const bounds = await icon.boundingBox();
      expect(bounds?.width).toBe(36);
      await icon.click();
      await expect(otherProject.getByTitle("另一个工程的对话", { exact: true })).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/projects/${other.project.id}$`));
      await expect(emptyChatHeading(page)).toBeVisible();
      await currentProject.getByTitle("保留当前对话", { exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${currentPath}$`));
      await expect(composer).toHaveValue("尚未发送的内容要保留");
      await page.reload();
      await expect(currentProject.getByTitle("保留当前对话", { exact: true })).toBeVisible();
      await expect(otherProject.getByTitle("另一个工程的对话", { exact: true })).toBeVisible();
    }
    await page.screenshot({
      path: testInfo.outputPath(`projects-${mobile ? "mobile" : "desktop"}.png`)
    });
    await otherProject.getByTitle("另一个工程的对话", { exact: true }).click();
    await expect(page).toHaveURL(
      new RegExp(`/projects/${other.project.id}/sessions/${other.session.id}$`)
    );
    await expect(composer).toBeVisible();
    if (mobile) {
      const views = page.getByRole("navigation", { name: "快捷工作区视图切换" });
      await expect(views.getByRole("button", { name: "对话", exact: true })).toHaveAttribute(
        "aria-current",
        "page"
      );
      await expect(sidebar).toHaveCount(0);
    } else {
      await expect(workspaceView(page, "对话")).toHaveAttribute("aria-pressed", "true");
      await expect(currentProject.getByTitle("保留当前对话", { exact: true })).toBeVisible();
    }
  });
}

test("renames, archives and bulk deletes sessions in another project without navigating", async ({
  page
}) => {
  const { current, other, currentPath, sidebar, currentProject, otherProject } =
    await fixture(page);
  await currentProject
    .getByRole("button", { name: `展开 ${current.project.name}`, exact: true })
    .click();
  await otherProject
    .getByRole("button", { name: `展开 ${other.project.name}`, exact: true })
    .click();
  await otherProject
    .getByRole("button", { name: "另一个工程的对话 的更多操作", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "重命名", exact: true }).click();
  const rename = otherProject.getByRole("textbox", { name: "重命名 Session", exact: true });
  await rename.fill("浏览时重命名");
  await rename.press("Enter");
  await expect(otherProject.getByTitle("浏览时重命名", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${currentPath}$`));

  await otherProject.getByRole("button", { name: "浏览时重命名 的更多操作", exact: true }).click();
  await page.getByRole("menuitem", { name: "归档", exact: true }).click();
  await expect(otherProject.getByText("已归档 · 1", { exact: true })).toBeVisible();
  await expect(sidebar.getByRole("button", { name: "隐藏归档", exact: true })).toHaveText("1");
  await expect(currentProject.getByTitle("保留当前对话", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${currentPath}$`));
  await otherProject.getByRole("button", { name: "浏览时重命名 的更多操作", exact: true }).click();
  await page.getByRole("menuitem", { name: "恢复归档", exact: true }).click();
  await expect(otherProject.getByText("最近 · 1", { exact: true })).toBeVisible();

  await currentProject.getByRole("button", { name: "多选", exact: true }).click();
  await currentProject.getByRole("checkbox", { name: "选择 保留当前对话", exact: true }).check();
  await otherProject.getByRole("button", { name: "多选", exact: true }).click();
  await expect(currentProject.getByRole("checkbox")).toHaveCount(0);
  await expect(sidebar.getByRole("button", { name: "删除", exact: true })).toBeDisabled();
  await sidebar.getByRole("button", { name: "全选", exact: true }).click();
  await expect(
    otherProject.getByRole("checkbox", { name: "选择 浏览时重命名", exact: true })
  ).toBeChecked();
  await sidebar.getByRole("button", { name: "删除", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "删除对话", exact: true });
  await expect(dialog.getByRole("listitem")).toHaveCount(1);
  await expect(dialog.getByRole("listitem")).toContainText("浏览时重命名");
  const deletion = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/sessions/bulk-delete") && response.request().method() === "POST"
  );
  await dialog.getByRole("button", { name: "删除", exact: true }).click();
  const response = await deletion;
  expect(response.status()).toBe(200);
  expect(response.request().postDataJSON().ids).toEqual([other.session.id]);
  await expect(dialog).not.toBeVisible();
  await expect(otherProject.getByTitle("浏览时重命名", { exact: true })).toHaveCount(0);
  await expect(otherProject.getByText("暂无会话", { exact: true })).toBeVisible();
  await expect(currentProject.getByTitle("保留当前对话", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${currentPath}$`));
  const remaining = await apiJson<Array<{ id: string }>>(
    page.request,
    `/api/projects/${current.project.id}/sessions`
  );
  expect(remaining.map((session) => session.id)).toEqual([current.session.id]);
});

test("loads and retries an inactive project independently and can explicitly open an empty project", async ({
  page
}) => {
  const { currentPath, other, otherProject, sidebar } = await fixture(page);
  let releaseResponse!: () => void;
  const heldResponse = new Promise<void>((resolve) => {
    releaseResponse = resolve;
  });
  await page.route(`**/api/projects/${other.project.id}/sessions?archived=true`, async (route) => {
    await heldResponse;
    await route.fulfill({ status: 503, json: { message: "暂时无法加载" } });
  });
  await otherProject
    .getByRole("button", { name: `展开 ${other.project.name}`, exact: true })
    .click();
  await expect(otherProject.getByRole("status")).toContainText("正在加载会话");
  await expect(otherProject.getByText("暂无会话", { exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${currentPath}$`));
  releaseResponse();
  await expect(otherProject.getByRole("alert")).toContainText("会话加载失败");
  await page.unroute(`**/api/projects/${other.project.id}/sessions?archived=true`);
  await otherProject.getByRole("button", { name: "重试", exact: true }).click();
  await expect(otherProject.getByTitle("另一个工程的对话", { exact: true })).toBeVisible();
  await expect(otherProject.getByRole("alert")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${currentPath}$`));

  await apiJson(page.request, "/api/sessions/bulk-delete", {
    method: "POST",
    csrf: other.csrf,
    data: { ids: [other.session.id], purgeSource: false }
  });
  await page.reload();
  await expect(otherProject.getByText("暂无会话", { exact: true })).toBeVisible();
  await otherProject.getByRole("button", { name: other.project.name, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${other.project.id}$`));
  await expect(emptyChatHeading(page)).toBeVisible();
  await expect(sidebar.getByRole("button", { name: "新建对话", exact: true })).toBeEnabled();
  await sidebar.getByRole("button", { name: "新建对话", exact: true }).click();
  await page.getByRole("button", { name: "开始全新对话", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${other.project.id}/sessions/[^/]+$`));
  await expect(page.locator(".composer-shell textarea")).toBeVisible();
});

test("opens terminal sessions from another project in the terminal conversation tab", async ({
  page
}) => {
  const { other, currentPath, otherProject } = await fixture(page);
  const terminal = await apiJson<{ session: { id: string } }>(
    page.request,
    `/api/projects/${other.project.id}/terminal-sessions`,
    { method: "POST", csrf: other.csrf, data: { title: "另一个工程的终端", profileId: "shell" } }
  );
  await otherProject
    .getByRole("button", { name: `展开 ${other.project.name}`, exact: true })
    .click();
  await expect(otherProject.getByTitle("另一个工程的终端", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${currentPath}$`));
  await otherProject.getByTitle("另一个工程的终端", { exact: true }).click();
  await expect(page).toHaveURL(
    new RegExp(`/projects/${other.project.id}/sessions/${terminal.session.id}$`)
  );
  await expect(workspaceView(page, "终端对话")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: /另一个工程的终端/ })).toBeVisible();
});

test("switches conversations and sends in newly created chats while several projects stay expanded", async ({
  page
}) => {
  const { current, other, currentProject, otherProject, currentPath } = await fixture(page);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await currentProject
    .getByRole("button", { name: `展开 ${current.project.name}`, exact: true })
    .click();
  await otherProject
    .getByRole("button", { name: `展开 ${other.project.name}`, exact: true })
    .click();
  const composer = page.locator(".composer-shell textarea");
  await composer.fill("当前工程的未发送草稿");
  await otherProject.getByTitle("另一个工程的对话", { exact: true }).click();
  await expect(page).toHaveURL(
    new RegExp(`/projects/${other.project.id}/sessions/${other.session.id}$`)
  );
  await expect(composer).toHaveValue("");
  await composer.fill("切换后的消息");
  await page.getByRole("button", { name: "发送消息", exact: true }).click();
  await page.getByRole("button", { name: "使用该模型发送", exact: true }).click();
  await expect(page.getByText("已收到：切换后的消息", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "新建对话", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "新建对话", exact: true });
  await expect(dialog.getByText(other.project.name, { exact: true })).toBeVisible();
  await expect(dialog.getByText(other.directory, { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "开始全新对话", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page).not.toHaveURL(new RegExp(`/sessions/${other.session.id}$`));
  const createdPath = new URL(page.url()).pathname;
  expect(createdPath).toContain(`/projects/${other.project.id}/sessions/`);
  await expect(composer).toHaveValue("");
  await expect(page.getByText("已收到：切换后的消息", { exact: true })).toHaveCount(0);
  await composer.fill("新对话能正常发送");
  await page.getByRole("button", { name: "发送消息", exact: true }).click();
  await page.getByRole("button", { name: "使用该模型发送", exact: true }).click();
  await expect(page.getByText("已收到：新对话能正常发送", { exact: true })).toBeVisible();
  await currentProject.getByTitle("保留当前对话", { exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${currentPath}$`));
  await expect(composer).toHaveValue("当前工程的未发送草稿");
  await expect(page.getByText("已收到：新对话能正常发送", { exact: true })).toHaveCount(0);
  await otherProject.getByTitle("新对话能正常发送", { exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${createdPath}$`));
  await expect(page.getByText("已收到：新对话能正常发送", { exact: true })).toBeVisible();
  await otherProject.getByTitle("另一个工程的对话", { exact: true }).click();
  await expect(page.getByText("已收到：切换后的消息", { exact: true })).toBeVisible();
  await expect(page.getByText("已收到：新对话能正常发送", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "新建对话", exact: true }).click();
  await dialog.getByRole("button", { name: "开始全新对话", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("已收到：切换后的消息", { exact: true })).toHaveCount(0);
  await composer.fill("连续新建后仍可发送");
  await page.getByRole("button", { name: "发送消息", exact: true }).click();
  await page.getByRole("button", { name: "使用该模型发送", exact: true }).click();
  await expect(page.getByText("已收到：连续新建后仍可发送", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("selects a project from home before creating a conversation", async ({ page }) => {
  const { other } = await fixture(page);
  await page.goto("/");
  const sidebar = page.locator(".workspace-sidebar");
  await sidebar.getByRole("button", { name: other.project.name, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${other.project.id}$`));
  await expect(workspaceView(page, "对话")).toHaveAttribute("aria-pressed", "true");
  await sidebar.getByRole("button", { name: "新建对话", exact: true }).click();
  await page.getByRole("button", { name: "开始全新对话", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${other.project.id}/sessions/[^/]+$`));
  await page.locator(".composer-shell textarea").fill("从首页进入工程后发送");
  await page.getByRole("button", { name: "发送消息", exact: true }).click();
  await page.getByRole("button", { name: "使用该模型发送", exact: true }).click();
  await expect(page.getByText("已收到：从首页进入工程后发送", { exact: true })).toBeVisible();
});
