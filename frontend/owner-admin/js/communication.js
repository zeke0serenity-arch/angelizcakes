(function () {
  const storageKey = "angelizCakes.storefrontInquiries.v1";
  const list = document.getElementById("storefrontInquiryList");
  const detail = document.getElementById("storefrontInquiryDetail");
  const status = document.getElementById("communicationStatus");
  const inboxTab = document.getElementById("inboxTab");
  const archivedTab = document.getElementById("archivedTab");
  let selectedInquiryId = "";
  let activeFolder = "inbox";
  let inquiries = [];
  let lastLoadError = "";

  async function loadConversationsFromDb() {
    lastLoadError = "";
    try {
      const api = window.ownerAdminApi || window.branchAdminApi;
      if (!api) throw new Error("Admin API client is unavailable.");
      const [convSettled, inqSettled] = await Promise.allSettled([
        api.requestJson("/api/v1/admin/conversations?limit=200"),
        api.requestJson("/api/v1/admin/inquiries?limit=200"),
      ]);
      if (convSettled.status === "rejected" && inqSettled.status === "rejected") {
        throw convSettled.reason || inqSettled.reason || new Error("Could not load messages.");
      }
      const convRes = convSettled.status === "fulfilled" ? convSettled.value : { items: [] };
      const inqRes = inqSettled.status === "fulfilled" ? inqSettled.value : { items: [] };
      const convs = Array.isArray(convRes.items) ? convRes.items : [];
      const rawInqs = Array.isArray(inqRes.items) ? inqRes.items : [];

      const mappedConvs = convs.map(c => {
        const msgs = Array.isArray(c.messages) ? c.messages : [];
        const firstCustomerMsg = msgs.find(m => String(m.direction || "").toLowerCase() === "in" || (m.senderRole && m.senderRole !== "admin" && m.senderRole !== "super_admin")) || msgs[0];
        const adminReply = [...msgs].reverse().find(m => String(m.direction || "").toLowerCase() === "out" || m.senderRole === "admin" || m.senderRole === "super_admin");
        return {
          id: `conv-${c.id}`,
          conversationId: c.id,
          name: c.contactName || c.customer?.name || c.customerName || "Customer",
          email: c.contactEmail || c.email || c.customer?.email || c.contact || "No email provided",
          subject: c.topic || c.subject || "Storefront Inquiry",
          details: firstCustomerMsg?.content || firstCustomerMsg?.body || c.lastMessage || "",
          submittedAt: c.createdAt || c.updatedAt || new Date().toISOString(),
          reply: adminReply?.content || adminReply?.body,
          repliedAt: adminReply?.createdAt,
          archived: String(c.status || "open").toLowerCase() === "archived"
        };
      });

      const formatInquiryDetails = raw => {
        if (!raw) return "";
        if (typeof raw === "string") return raw;
        if (typeof raw === "object") {
          return raw.message || raw.details || raw.subject || Object.entries(raw).map(([k, v]) => `${k}: ${v}`).join(" · ");
        }
        return String(raw);
      };

      const mappedInqs = rawInqs
        .filter(iq => {
          const iqSubject = (iq.details && typeof iq.details === "object" && iq.details.subject) ? iq.details.subject : iq.summary;
          return !mappedConvs.some(c =>
            c.conversationId === `website-${iq.id}`
            || (String(c.email || "").toLowerCase() === String(iq.email || "").toLowerCase()
              && (c.subject === iqSubject || c.subject === iq.summary || c.details === iq.summary))
          );
        })
        .map(iq => {
          const subj = (iq.details && typeof iq.details === "object" && iq.details.subject)
            ? String(iq.details.subject)
            : (iq.summary || "Storefront Inquiry");
          const bodyText = (iq.details && typeof iq.details === "object" && iq.details.subject && iq.summary)
            ? String(iq.summary)
            : (formatInquiryDetails(iq.details) || iq.notes || iq.summary || "");
          return {
            id: `inq-${iq.id}`,
            inquiryId: iq.id,
            name: iq.customerName || "Guest",
            email: iq.email || iq.phone || "No email provided",
            subject: subj,
            details: bodyText,
            submittedAt: iq.createdAt || new Date().toISOString(),
            reply: iq.notes || undefined,
            archived: String(iq.status || "").toLowerCase() === "resolved" || String(iq.status || "").toLowerCase() === "archived"
          };
        });

      inquiries = [...mappedConvs, ...mappedInqs];
    } catch (err) {
      inquiries = [];
      lastLoadError = `Error loading messages from database: ${err.message || "Connection failed"}`;
    }
    renderInbox();
  }

  function showEmptyDetail(message) {
    detail.replaceChildren();
    const empty = document.createElement("p");
    empty.className = "communication-empty-detail";
    empty.textContent = message || (activeFolder === "archived"
      ? "Select an archived conversation to view its details."
      : "Select a storefront message to view its details.");
    detail.append(empty);
  }

  function renderSelectedInquiry() {
    const inquiry = inquiries.find((item) => item.id === selectedInquiryId);
    if (!inquiry) {
      selectedInquiryId = "";
      showEmptyDetail();
      return;
    }

    detail.replaceChildren();
    const heading = document.createElement("div");
    heading.className = "communication-detail-heading";

    const title = document.createElement("h3");
    title.textContent = inquiry.subject;
    heading.append(title);
    if (inquiry.archived) {
      const archivedLabel = document.createElement("span");
      archivedLabel.className = "communication-archived-label";
      archivedLabel.textContent = "Archived";
      heading.append(archivedLabel);
    }

    const date = document.createElement("time");
    date.dateTime = inquiry.submittedAt;
    const submittedAt = new Date(inquiry.submittedAt);
    date.textContent = Number.isNaN(submittedAt.getTime())
      ? inquiry.submittedAt
      : submittedAt.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });

    const sender = document.createElement("p");
    sender.className = "communication-sender";
    sender.textContent = `${inquiry.name} · ${inquiry.email}`;

    const message = document.createElement("p");
    message.className = "communication-detail-message";
    message.textContent = inquiry.details;

    detail.append(heading, date, sender, message);

    if (inquiry.archived || typeof inquiry.reply === "string") {
      const savedReply = document.createElement("section");
      savedReply.className = "communication-saved-reply";
      const replyHeading = document.createElement("h4");
      replyHeading.textContent = "Your reply";
      const replyMessage = document.createElement("p");
      replyMessage.textContent = inquiry.reply || "No reply text was saved.";
      savedReply.append(replyHeading, replyMessage);
      detail.append(savedReply);
    } else {
      const form = document.createElement("form");
      form.className = "communication-reply-form";
      const label = document.createElement("label");
      label.htmlFor = "communicationReplyMessage";
      label.textContent = `Reply to ${inquiry.email}`;
      const replyInput = document.createElement("textarea");
      replyInput.id = "communicationReplyMessage";
      replyInput.name = "reply";
      replyInput.rows = 5;
      replyInput.required = true;
      replyInput.maxLength = 5000;
      replyInput.placeholder = "Write your reply...";
      const submit = document.createElement("button");
      submit.className = "communication-reply";
      submit.type = "submit";
      submit.textContent = "Save Reply & Archive";
      form.append(label, replyInput, submit);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (inquiry.archived || typeof inquiry.reply === "string") {
          renderInbox();
          return;
        }

        const replyText = replyInput.value.trim();
        if (!replyText) {
          replyInput.setCustomValidity("Enter a reply before archiving this message.");
          replyInput.reportValidity();
          replyInput.addEventListener("input", () => replyInput.setCustomValidity(""), { once: true });
          return;
        }

        submit.disabled = true;
        status.textContent = "Sending reply and archiving…";
        try {
          const api = window.ownerAdminApi || window.branchAdminApi;
          if (!api) throw new Error("Admin API client is unavailable.");
          if (inquiry.conversationId) {
            await api.mutateJson("POST", `/api/v1/admin/conversations/${encodeURIComponent(inquiry.conversationId)}/email-reply`, { message: replyText });
            await api.mutateJson("PATCH", `/api/v1/admin/conversations/${encodeURIComponent(inquiry.conversationId)}`, { status: "archived" });
          } else if (inquiry.inquiryId) {
            await api.mutateJson("PATCH", `/api/v1/admin/inquiries/${encodeURIComponent(inquiry.inquiryId)}`, { status: "resolved", notes: replyText });
          }
          activeFolder = "archived";
          selectedInquiryId = inquiry.id;
          await loadConversationsFromDb();
          status.textContent = "Reply sent, saved to database, and message archived.";
        } catch (error) {
          console.error("Could not save reply and archive storefront inquiry:", error);
          status.textContent = error.message || "Could not send reply. Please try again.";
          submit.disabled = false;
        }
      });
      detail.append(form);
    }
  }

  function renderInbox() {
    list.replaceChildren();
    inboxTab.setAttribute("aria-pressed", String(activeFolder === "inbox"));
    archivedTab.setAttribute("aria-pressed", String(activeFolder === "archived"));
    const visibleInquiries = inquiries.filter((inquiry) =>
      activeFolder === "archived" ? inquiry.archived === true : inquiry.archived !== true
    );
    status.textContent = lastLoadError || `${visibleInquiries.length} ${activeFolder === "archived" ? "archived " : ""}storefront message${visibleInquiries.length === 1 ? "" : "s"}`;

    if (!visibleInquiries.length) {
      const empty = document.createElement("p");
      empty.className = "communication-empty-list";
      empty.textContent = lastLoadError
        ? "Messages cannot be displayed."
        : activeFolder === "archived" ? "No archived messages yet." : "No storefront messages yet.";
      list.append(empty);
      showEmptyDetail(lastLoadError
        ? "Message details are unavailable."
        : activeFolder === "archived" ? "No archived conversations yet." : "No storefront messages yet.");
      return;
    }

    const sortedInquiries = visibleInquiries
      .slice()
      .sort((left, right) => right.submittedAt.localeCompare(left.submittedAt));
    sortedInquiries.forEach((inquiry) => {
      const button = document.createElement("button");
      button.className = "communication-inquiry";
      button.type = "button";
      button.dataset.inquiryId = inquiry.id;
      button.setAttribute("aria-pressed", String(inquiry.id === selectedInquiryId));

      const name = document.createElement("strong");
      name.textContent = inquiry.name;
      const subject = document.createElement("span");
      subject.textContent = inquiry.subject;
      button.append(name, subject);
      button.addEventListener("click", () => {
        selectedInquiryId = inquiry.id;
        list.querySelectorAll(".communication-inquiry").forEach((item) => {
          item.setAttribute("aria-pressed", String(item.dataset.inquiryId === selectedInquiryId));
        });
        renderSelectedInquiry();
      });
      list.append(button);
    });

    if (!sortedInquiries.some((inquiry) => inquiry.id === selectedInquiryId)) {
      selectedInquiryId = sortedInquiries[0].id;
    }
    Array.from(list.querySelectorAll(".communication-inquiry"))
      .find((button) => button.dataset.inquiryId === selectedInquiryId)
      ?.setAttribute("aria-pressed", "true");
    renderSelectedInquiry();
  }

  window.addEventListener("storage", (event) => {
    if (event.key === storageKey || event.key === null) {
      renderInbox();
    }
  });

  inboxTab.addEventListener("click", () => {
    activeFolder = "inbox";
    selectedInquiryId = "";
    renderInbox();
  });
  archivedTab.addEventListener("click", () => {
    activeFolder = "archived";
    selectedInquiryId = "";
    renderInbox();
  });

  window.refreshOwnerCommunication = loadConversationsFromDb;
  loadConversationsFromDb();
})();
