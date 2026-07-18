/* ============================================================
   OuiNav · 前端逻辑
   1. 常量与状态      4. 主题
   2. DOM 引用        5. 登录 / 退出
   3. 启动流程        6. 导航项渲染
                      7. 新建 / 编辑 / 删除
                      8. 图标处理
                      9. 拖拽排序
                     10. 工具函数
   ============================================================ */

/* ------------------------------ 1. 常量与状态 ------------------------------ */

const THEME_STORAGE_KEY = "ouinav-theme";
const DRAG_THRESHOLD = 4;
const TOUCH_LONG_PRESS_MS = 300;
const TOUCH_CANCEL_DISTANCE = 10;
const ICON_MAX_SIZE = 112;
const STAGGER_CAP = 12;

const state = {
  authenticated: false,
  links: [],
  pendingIconDataUrl: "",
  editingId: "",
  theme: "light",
  sortSession: null,
};

let firstRender = true;

/* ------------------------------ 2. DOM 引用 ------------------------------ */

const elements = {
  authOverlay: document.querySelector("#authOverlay"),
  authForm: document.querySelector("#authForm"),
  authError: document.querySelector("#authError"),
  authSubmit: document.querySelector("#authSubmit"),
  passwordInput: document.querySelector("#passwordInput"),
  togglePasswordButton: document.querySelector("#togglePasswordButton"),
  passwordEyeIcon: document.querySelector("#passwordEyeIcon"),
  passwordEyeOffIcon: document.querySelector("#passwordEyeOffIcon"),
  rememberInput: document.querySelector("#rememberInput"),
  themeToggleButton: document.querySelector("#themeToggleButton"),
  themeIconSun: document.querySelector("#themeIconSun"),
  themeIconMoon: document.querySelector("#themeIconMoon"),
  logoutButton: document.querySelector("#logoutButton"),
  topbar: document.querySelector("#topbar"),
  serviceGrid: document.querySelector("#serviceGrid"),
  emptyState: document.querySelector("#emptyState"),
  cardTemplate: document.querySelector("#serviceCardTemplate"),
  addCardTemplate: document.querySelector("#addCardTemplate"),
  openCreateButton: document.querySelector("#openCreateButton"),
  emptyCreateButton: document.querySelector("#emptyCreateButton"),
  createModal: document.querySelector("#createModal"),
  closeCreateButton: document.querySelector("#closeCreateButton"),
  cancelCreateButton: document.querySelector("#cancelCreateButton"),
  createForm: document.querySelector("#createForm"),
  createSubmit: document.querySelector("#createSubmit"),
  createError: document.querySelector("#createError"),
  editingIdInput: document.querySelector("#editingIdInput"),
  createTitle: document.querySelector("#createTitle"),
  iconInput: document.querySelector("#iconInput"),
  iconFileName: document.querySelector("#iconFileName"),
  iconPreview: document.querySelector("#iconPreview"),
  iconPreviewImage: document.querySelector("#iconPreviewImage"),
  iconPreviewText: document.querySelector("#iconPreviewText"),
};

/* ------------------------------ 3. 启动流程 ------------------------------ */

boot();

async function boot() {
  await cleanupLegacyServiceWorkers();
  initializeTheme();
  bindEvents();

  try {
    const session = await requestJson("/api/session");
    if (session.authenticated) {
      unlockUi();
      await loadLinks();
      return;
    }
  } catch (error) {
    console.error(error);
  }

  lockUi();
}

function bindEvents() {
  elements.authForm.addEventListener("submit", handleAuthSubmit);
  elements.togglePasswordButton.addEventListener("click", togglePasswordVisibility);
  elements.themeToggleButton.addEventListener("click", handleThemeToggle);
  elements.logoutButton.addEventListener("click", handleLogout);
  elements.openCreateButton.addEventListener("click", openCreateModal);
  elements.emptyCreateButton.addEventListener("click", openCreateModal);
  elements.closeCreateButton.addEventListener("click", closeCreateModal);
  elements.cancelCreateButton.addEventListener("click", closeCreateModal);
  elements.createForm.addEventListener("submit", handleCreateSubmit);
  elements.iconInput.addEventListener("change", handleIconChange);
  document.addEventListener("keydown", handleGlobalKeydown);
}

function lockUi() {
  document.body.classList.add("modal-open");
  elements.authOverlay.classList.remove("hidden");
  elements.topbar.classList.add("hidden");
  elements.openCreateButton.classList.add("hidden");
  elements.serviceGrid.classList.add("hidden");
  elements.emptyState.classList.add("hidden");
}

function unlockUi() {
  state.authenticated = true;
  firstRender = true;
  document.body.classList.remove("modal-open");
  elements.authOverlay.classList.add("hidden");
  elements.topbar.classList.remove("hidden");
  elements.openCreateButton.classList.remove("hidden");
}

function handleGlobalKeydown(event) {
  if (event.key === "Escape" && !elements.createModal.classList.contains("hidden")) {
    closeCreateModal();
  }
}

/* ------------------------------ 4. 主题 ------------------------------ */

function initializeTheme() {
  const storedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(storedTheme || (prefersDark ? "dark" : "light"));
}

function handleThemeToggle() {
  const nextTheme = state.theme === "light" ? "dark" : "light";
  applyTheme(nextTheme);
  localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
}

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  elements.themeIconSun.classList.toggle("hidden", theme !== "light");
  elements.themeIconMoon.classList.toggle("hidden", theme !== "dark");
}

/* ------------------------------ 5. 登录 / 退出 ------------------------------ */

async function handleAuthSubmit(event) {
  event.preventDefault();

  const formData = new FormData(elements.authForm);
  const password = String(formData.get("password") || "");
  const remember = Boolean(formData.get("remember"));

  setButtonLoading(elements.authSubmit, true, "验证中...");
  hideError(elements.authError);

  try {
    await requestJson("/api/auth", {
      method: "POST",
      body: JSON.stringify({ password, remember }),
    });

    unlockUi();
    await loadLinks();
    elements.authForm.reset();
    resetPasswordField();
  } catch (error) {
    showError(elements.authError, error.message || "密码错误，请重试");
  } finally {
    setButtonLoading(elements.authSubmit, false, "登录");
  }
}

async function handleLogout() {
  try {
    await requestJson("/api/auth", { method: "DELETE" });
  } catch (error) {
    console.error(error);
  } finally {
    state.authenticated = false;
    state.links = [];
    elements.serviceGrid.replaceChildren();
    elements.authForm.reset();
    resetPasswordField();
    closeCreateModal();
    lockUi();
  }
}

function togglePasswordVisibility() {
  const willShow = elements.passwordInput.type === "password";
  elements.passwordInput.type = willShow ? "text" : "password";
  elements.passwordEyeIcon.classList.toggle("hidden", willShow);
  elements.passwordEyeOffIcon.classList.toggle("hidden", !willShow);
}

function resetPasswordField() {
  elements.passwordInput.type = "password";
  elements.passwordEyeIcon.classList.remove("hidden");
  elements.passwordEyeOffIcon.classList.add("hidden");
}

/* ------------------------------ 6. 导航项渲染 ------------------------------ */

async function loadLinks() {
  const payload = await requestJson("/api/links");
  state.links = Array.isArray(payload.links) ? payload.links : [];
  renderLinks();
}

function renderLinks() {
  elements.serviceGrid.replaceChildren();

  if (!state.links.length) {
    elements.serviceGrid.classList.add("hidden");
    elements.emptyState.classList.remove("hidden");
    firstRender = false;
    return;
  }

  const fragment = document.createDocumentFragment();

  state.links.forEach((link, indexValue) => {
    fragment.append(buildServiceCard(link, indexValue, firstRender));
  });

  const addTile = elements.addCardTemplate.content.firstElementChild.cloneNode(true);
  if (firstRender) {
    addTile.classList.add("reveal");
    addTile.style.setProperty("--stagger", Math.min(state.links.length, STAGGER_CAP));
  }
  addTile.addEventListener("click", openCreateModal);
  fragment.append(addTile);

  elements.serviceGrid.append(fragment);
  elements.emptyState.classList.add("hidden");
  elements.serviceGrid.classList.remove("hidden");
  firstRender = false;
}

function buildServiceCard(link, indexValue, animate) {
  const card = elements.cardTemplate.content.firstElementChild.cloneNode(true);
  const index = card.querySelector(".service-index");
  const cardLink = card.querySelector(".service-main");
  const title = card.querySelector(".service-title");
  const description = card.querySelector(".service-desc");
  const domain = card.querySelector(".service-domain");
  const iconImage = card.querySelector(".service-icon-image");
  const iconLetter = card.querySelector(".service-icon-letter");
  const editButton = card.querySelector(".edit-button");
  const deleteButton = card.querySelector(".delete-button");

  card.dataset.id = link.id;
  if (animate) {
    card.classList.add("reveal");
    card.style.setProperty("--stagger", Math.min(indexValue, STAGGER_CAP));
  }
  index.textContent = `#${String(indexValue + 1).padStart(2, "0")}`;
  cardLink.href = link.url;
  title.textContent = link.name;

  const normalizedDescription = String(link.description || "").trim();
  description.textContent = normalizedDescription;
  description.classList.toggle("hidden", !normalizedDescription);

  domain.textContent = extractHostname(link.url);

  if (link.icon) {
    iconImage.src = link.icon;
    iconImage.classList.remove("hidden");
    iconLetter.classList.add("hidden");
  } else {
    iconLetter.textContent = monogramOf(link.name);
  }

  editButton.addEventListener("click", () => openEditModal(link));
  deleteButton.addEventListener("click", () => handleDeleteLink(link.id));
  attachDragHandler(card, link.id);

  return card;
}

function extractHostname(url) {
  try {
    return new URL(url).hostname;
  } catch (error) {
    return "";
  }
}

function monogramOf(name) {
  const firstChar = String(name || "").trim().charAt(0);
  return (firstChar || "•").toUpperCase();
}

/* ------------------------------ 7. 新建 / 编辑 / 删除 ------------------------------ */

function openCreateModal() {
  if (!state.authenticated) {
    return;
  }

  state.editingId = "";
  elements.editingIdInput.value = "";
  elements.createSubmit.textContent = "添加到主页";
  elements.createTitle.textContent = "添加新的服务链接";
  document.body.classList.add("modal-open");
  elements.createModal.classList.remove("hidden");
}

function openEditModal(link) {
  state.editingId = link.id;
  elements.editingIdInput.value = link.id;
  elements.createForm.elements.name.value = link.name || "";
  elements.createForm.elements.url.value = link.url || "";
  elements.createForm.elements.description.value = link.description || "";
  state.pendingIconDataUrl = link.icon || "";

  if (link.icon) {
    renderIconPreview(link.icon);
    elements.iconFileName.textContent = "当前已保存图标";
  } else {
    resetIconPreview();
  }

  elements.createSubmit.textContent = "保存修改";
  elements.createTitle.textContent = "编辑服务链接";
  document.body.classList.add("modal-open");
  elements.createModal.classList.remove("hidden");
}

function closeCreateModal() {
  elements.createModal.classList.add("hidden");
  if (state.authenticated) {
    document.body.classList.remove("modal-open");
  }
  elements.createForm.reset();
  state.editingId = "";
  elements.editingIdInput.value = "";
  elements.createSubmit.textContent = "添加到主页";
  elements.createTitle.textContent = "添加新的服务链接";
  resetIconPreview();
  hideError(elements.createError);
}

async function handleCreateSubmit(event) {
  event.preventDefault();

  const formData = new FormData(elements.createForm);
  const payload = {
    id: state.editingId,
    name: String(formData.get("name") || "").trim(),
    url: String(formData.get("url") || "").trim(),
    description: String(formData.get("description") || "").trim(),
    icon: state.pendingIconDataUrl,
  };

  setButtonLoading(
    elements.createSubmit,
    true,
    state.editingId ? "保存中..." : "添加中..."
  );
  hideError(elements.createError);

  try {
    const response = await requestJson("/api/links", {
      method: state.editingId ? "PUT" : "POST",
      body: JSON.stringify(payload),
    });

    state.links = Array.isArray(response.links) ? response.links : state.links;
    renderLinks();
    closeCreateModal();
  } catch (error) {
    showError(elements.createError, error.message || "保存失败，请稍后重试。");
  } finally {
    setButtonLoading(elements.createSubmit, false, "添加到主页");
  }
}

async function handleDeleteLink(id) {
  if (state.sortSession) {
    return;
  }

  const confirmed = window.confirm("确认删除这个导航项吗？");

  if (!confirmed) {
    return;
  }

  try {
    const response = await requestJson("/api/links", {
      method: "DELETE",
      body: JSON.stringify({ id }),
    });

    state.links = Array.isArray(response.links) ? response.links : [];
    renderLinks();
  } catch (error) {
    window.alert(error.message || "删除失败，请稍后重试。");
  }
}

/* ------------------------------ 8. 图标处理 ------------------------------ */

async function handleIconChange(event) {
  const [file] = event.target.files || [];

  if (!file) {
    resetIconPreview();
    return;
  }

  try {
    state.pendingIconDataUrl = await imageFileToDataUrl(file, ICON_MAX_SIZE);
    renderIconPreview(state.pendingIconDataUrl);
    elements.iconFileName.textContent = file.name;
  } catch (error) {
    resetIconPreview();
    showError(elements.createError, "图标处理失败，请换一张图片再试。");
  }
}

function resetIconPreview() {
  state.pendingIconDataUrl = "";
  elements.iconPreview.classList.remove("has-image");
  elements.iconPreviewImage.src = "";
  elements.iconPreviewImage.classList.add("hidden");
  elements.iconPreviewText.classList.remove("hidden");
  elements.iconFileName.textContent = "未选择文件";
}

function renderIconPreview(src) {
  elements.iconPreview.classList.add("has-image");
  elements.iconPreviewImage.src = src;
  elements.iconPreviewImage.classList.remove("hidden");
  elements.iconPreviewText.classList.add("hidden");
}

/* ------------------------------ 9. 拖拽排序 ------------------------------ */

function attachDragHandler(card, linkId) {
  card.addEventListener("pointerdown", (event) => onCardPointerDown(event, card, linkId));
}

function onCardPointerDown(event, card, linkId) {
  if (state.sortSession || event.button === 2) {
    return;
  }

  // 在按钮上按下时不接管，让编辑/删除的点击照常触发
  if (event.target.closest("button")) {
    return;
  }

  const pointerId = event.pointerId;
  const startX = event.clientX;
  const startY = event.clientY;
  const isTouch = event.pointerType === "touch";
  let started = false;
  let longPressTimer = 0;

  const session = {
    card,
    linkId,
    pointerId,
    offsetX: 0,
    offsetY: 0,
    homeRect: null,
    lastX: startX,
    lastY: startY,
    originalOrder: state.links.map((item) => item.id),
  };

  const onMove = (moveEvent) => {
    if (moveEvent.pointerId !== pointerId) {
      return;
    }

    session.lastX = moveEvent.clientX;
    session.lastY = moveEvent.clientY;

    if (!started) {
      const movedX = Math.abs(moveEvent.clientX - startX);
      const movedY = Math.abs(moveEvent.clientY - startY);

      if (isTouch) {
        // 触摸端靠长按启动；位移过大说明是滚动/滑动，放弃本次拖拽
        if (movedX > TOUCH_CANCEL_DISTANCE || movedY > TOUCH_CANCEL_DISTANCE) {
          cleanup();
        }
        return;
      }

      if (movedX < DRAG_THRESHOLD && movedY < DRAG_THRESHOLD) {
        return;
      }

      started = true;
      beginDrag(session, moveEvent.clientX, moveEvent.clientY);
    }

    moveEvent.preventDefault();
    updateDrag(session, moveEvent.clientX, moveEvent.clientY);
  };

  const onUp = (upEvent) => {
    if (upEvent.pointerId !== pointerId) {
      return;
    }

    cleanup();

    if (started) {
      endDrag(session);
      suppressNextClick(card);
    }
  };

  const onCancel = () => {
    cleanup();

    if (started) {
      cancelDrag(session);
    }
  };

  const cleanup = () => {
    window.clearTimeout(longPressTimer);
    window.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointerup", onUp, true);
    window.removeEventListener("pointercancel", onCancel, true);
  };

  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("pointercancel", onCancel, true);

  if (isTouch) {
    // 触摸端：长按 TOUCH_LONG_PRESS_MS 后才进入拖拽，此前的滑动手势留给页面滚动
    longPressTimer = window.setTimeout(() => {
      if (state.sortSession) {
        return;
      }

      started = true;
      beginDrag(session, session.lastX, session.lastY);
      lockTouchScroll();
    }, TOUCH_LONG_PRESS_MS);
  }
}

// 拖拽期间锁定页面滚动（触摸端），松手后恢复
function lockTouchScroll() {
  document.addEventListener("touchmove", preventTouchScroll, { passive: false });
}

function unlockTouchScroll() {
  document.removeEventListener("touchmove", preventTouchScroll);
}

function preventTouchScroll(event) {
  event.preventDefault();
}

function suppressNextClick(card) {
  const handler = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  card.addEventListener("click", handler, true);
  window.setTimeout(() => card.removeEventListener("click", handler, true), 0);
}

function beginDrag(session, clientX, clientY) {
  state.sortSession = session;
  const rect = session.card.getBoundingClientRect();
  session.offsetX = clientX - rect.left;
  session.offsetY = clientY - rect.top;
  session.homeRect = rect;

  session.card.classList.add("is-dragging");
  session.card.style.transition = "none";
  session.card.style.pointerEvents = "none";
  elements.serviceGrid.classList.add("is-sorting");

  updateDrag(session, clientX, clientY);
}

function updateDrag(session, clientX, clientY) {
  const dx = clientX - session.offsetX - session.homeRect.left;
  const dy = clientY - session.offsetY - session.homeRect.top;
  session.card.style.transform = `translate(${dx}px, ${dy}px) scale(1.03)`;

  const hit = document.elementFromPoint(clientX, clientY);
  const targetCard = hit?.closest(".service-card");

  if (!targetCard || targetCard === session.card) {
    return;
  }

  if (!elements.serviceGrid.contains(targetCard)) {
    return;
  }

  const targetRect = targetCard.getBoundingClientRect();
  const insertBefore = clientX < targetRect.left + targetRect.width / 2;
  reorderDraggedCard(session, targetCard, insertBefore);
}

function reorderDraggedCard(session, targetCard, insertBefore) {
  const grid = elements.serviceGrid;
  const siblings = [...grid.children].filter(
    (node) => node.classList.contains("service-card") && node !== session.card
  );

  // 1. 清掉兄弟卡片的位移与过渡，定格到自然位置
  for (const sibling of siblings) {
    sibling.style.transition = "none";
    sibling.style.transform = "";
  }
  void grid.offsetHeight;

  // 2. 记录移动前的位置（FLIP · First）
  const firstRects = new Map(
    siblings.map((sibling) => [sibling, sibling.getBoundingClientRect()])
  );

  // 3. 在 DOM 中移动被拖卡片
  if (insertBefore) {
    grid.insertBefore(session.card, targetCard);
  } else {
    grid.insertBefore(session.card, targetCard.nextSibling);
  }

  // 4. 反转：把兄弟卡片瞬时拉回原位（FLIP · Invert）
  for (const sibling of siblings) {
    const first = firstRects.get(sibling);
    const last = sibling.getBoundingClientRect();
    const deltaX = first.left - last.left;
    const deltaY = first.top - last.top;
    sibling.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
  }
  void grid.offsetHeight;

  // 5. 开启过渡，清除位移 → 平滑滑到新位置（FLIP · Play）
  for (const sibling of siblings) {
    sibling.style.transition = "";
    sibling.style.transform = "";
  }

  // 6. 更新被拖卡片的“家位置”，重新计算位移使其继续吸附指针
  session.card.style.transform = "none";
  session.homeRect = session.card.getBoundingClientRect();
  const dx = session.lastX - session.offsetX - session.homeRect.left;
  const dy = session.lastY - session.offsetY - session.homeRect.top;
  session.card.style.transform = `translate(${dx}px, ${dy}px) scale(1.03)`;
}

function endDrag(session) {
  unlockTouchScroll();
  // 清理被拖卡片样式，启用过渡让它平滑归位
  session.card.classList.remove("is-dragging");
  session.card.style.transition = "";
  session.card.style.pointerEvents = "";
  void session.card.offsetHeight;
  session.card.style.transform = "";

  for (const sibling of elements.serviceGrid.children) {
    if (sibling.classList.contains("service-card") && sibling !== session.card) {
      sibling.style.transition = "";
      sibling.style.transform = "";
    }
  }

  elements.serviceGrid.classList.remove("is-sorting");

  const nextOrder = [...elements.serviceGrid.children]
    .filter((node) => node.classList.contains("service-card"))
    .map((node) => node.dataset.id)
    .filter(Boolean);

  if (!orderChanged(session.originalOrder, nextOrder)) {
    state.sortSession = null;
    return;
  }

  persistOrder(nextOrder);
}

async function persistOrder(nextOrder) {
  try {
    const response = await requestJson("/api/links", {
      method: "PUT",
      body: JSON.stringify({ orderIds: nextOrder }),
    });

    state.links = Array.isArray(response.links) ? response.links : state.links;
    refreshCardIndices();
  } catch (error) {
    window.alert(error.message || "排序保存失败，请稍后重试。");
    renderLinks();
  } finally {
    state.sortSession = null;
  }
}

function cancelDrag(session) {
  unlockTouchScroll();
  session.card.classList.remove("is-dragging");
  session.card.style.transition = "";
  session.card.style.transform = "";
  session.card.style.pointerEvents = "";
  elements.serviceGrid.classList.remove("is-sorting");
  state.sortSession = null;
  renderLinks();
}

function refreshCardIndices() {
  const cards = [...elements.serviceGrid.children].filter((node) =>
    node.classList.contains("service-card")
  );

  cards.forEach((card, indexValue) => {
    const indexNode = card.querySelector(".service-index");
    if (indexNode) {
      indexNode.textContent = `#${String(indexValue + 1).padStart(2, "0")}`;
    }
  });
}

function orderChanged(previousOrder, nextOrder) {
  if (previousOrder.length !== nextOrder.length) {
    return true;
  }

  return previousOrder.some((id, index) => id !== nextOrder[index]);
}

/* ------------------------------ 10. 工具函数 ------------------------------ */

function showError(node, message) {
  node.textContent = message;
  node.classList.remove("hidden");
}

function hideError(node) {
  node.textContent = "";
  node.classList.add("hidden");
}

function setButtonLoading(button, loading, label) {
  button.disabled = loading;
  button.textContent = label;
  button.classList.toggle("is-loading", loading);
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  let payload = {};

  try {
    payload = await response.json();
  } catch (error) {
    payload = {};
  }

  if (!response.ok) {
    throw new Error(payload.message || "请求失败，请稍后重试。");
  }

  return payload;
}

async function imageFileToDataUrl(file, maxSize) {
  const dataUrl = await readAsDataUrl(file);
  const image = await loadImage(dataUrl);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Canvas is not supported.");
  }

  const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));

  canvas.width = width;
  canvas.height = height;
  context.drawImage(image, 0, 0, width, height);

  return canvas.toDataURL("image/webp", 0.86);
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Read failed"));
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Image load failed"));
    image.src = src;
  });
}

async function cleanupLegacyServiceWorkers() {
  if (!("serviceWorker" in navigator)) {
    return;
  }

  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));
  } catch (error) {
    console.error(error);
  }

  if ("caches" in window) {
    try {
      const cacheKeys = await caches.keys();
      await Promise.all(cacheKeys.map((key) => caches.delete(key)));
    } catch (error) {
      console.error(error);
    }
  }
}
