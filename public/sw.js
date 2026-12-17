self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("message", (event) => {
  if (event.data?.type === "TASK_COMPLETED") {
    self.registration.showNotification("أمين", { body: event.data.message || "اكتملت المهمة", icon: "/icon-192.png", data: { url: "/" } });
  }
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data?.url || "/"));
});
