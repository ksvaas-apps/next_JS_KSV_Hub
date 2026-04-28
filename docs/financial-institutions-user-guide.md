# Financial Institutions — User Guide

**Module:** Finance  
**Page:** Financial Institutions  
**Audience:** KSV Associates staff with Finance module access

---

## Overview

The Financial Institutions page is used to maintain a master list of banks and other financial institutions, along with their branch details. This data is referenced across the Finance module — for example, when importing bank statements or reconciling transactions.

The page has two sections:

1. **Institution Form** — Add a new institution or search for and edit an existing one.
2. **Branches Section** — Appears after selecting an institution. Manage branches by IFSC code.

---

## Section 1 — Institution Form

### 1.1 Opening State (Add / Find Mode)

When you first open the page, the form is in **Add / Find** mode. The card header shows a blue dot and the label **"Add / Find Institution"**. A hint reads: *"Type in any field to search existing records."*

**[Screenshot: Institution form in Add/Find mode — empty fields, blue header]**

---

### 1.2 Fields

| Field | Required | Description |
|---|---|---|
| **Institution Name** | Yes | Full legal name of the institution, e.g. *State Bank of India* |
| **Short Name** | Yes | Abbreviated identifier, e.g. *SBI* |
| **Institution Type** | Yes | Category selected from the dropdown (e.g. Bank, NBFC, Post Office) |
| **Statement Email** | No | Email address from which bank statements are sent, e.g. *statements@sbi.co.in* |

> Fields marked with a red asterisk (*) are mandatory. The form will not save until all required fields are filled in correctly.

**[Screenshot: Form with all four fields filled in]**

---

### 1.3 Live Search (Duplicate Detection)

As you type in the **Institution Name**, **Short Name**, or **Statement Email** fields, the system automatically searches for existing records after a short delay (400 ms). If matching records exist, a search results panel appears below the form.

The panel shows:
- A count of matches, e.g. *"3 matches — click to select"*
- A table with columns: Institution Name, Short Name, Type, Email

**[Screenshot: Search results panel showing matching institutions]**

Click any row to load that institution into the form for editing. The form will switch to Edit mode (see Section 1.5).

To dismiss the results without selecting, click the **×** button on the top-right of the results panel.

---

### 1.4 Saving a New Institution

Once you have filled in all required fields and no existing record matches your entry:

1. Click **Save Institution**.
2. A spinner and "Saving…" label appear while the record is being created.
3. On success, a green confirmation bar appears: *"Institution saved successfully!"*
4. The form automatically switches to Edit mode for the newly created institution.

**[Screenshot: Green success banner after saving]**

If a validation error occurs (e.g. invalid email format), a red message appears below the affected field. Correct the field and try again.

---

### 1.5 Editing an Existing Institution

After selecting an institution from the search results (or after saving a new one), the form enters **Edit mode**:

- The card header turns **amber/yellow** with the dot and label changing to *"Editing: [Institution Name]"*.
- The save button changes to **Update Institution** (amber colour).
- A **New / Reset** button appears in the top-right corner of the card.

**[Screenshot: Form in Edit mode with amber header and Update button]**

Make your changes and click **Update Institution** to save. A green confirmation banner will confirm the update.

---

### 1.6 Clearing the Form / Starting Over

| Button | What it does |
|---|---|
| **New / Reset** (top-right, Edit mode) | Clears all fields and returns to Add/Find mode |
| **Clear** (below form, Add mode) | Clears all typed values |
| **New Institution** (below form, Edit mode) | Same as New / Reset — returns to Add/Find mode |

---

## Section 2 — Branch Management

The Branches section appears **only when an institution is selected** (i.e., the form is in Edit mode). It is displayed in a separate card below the Institution Form.

### 2.1 Branch Card Header

The header shows:
- The label **"Branches"**
- Coloured pills showing the institution name, short name, type, and statement email for quick reference.
- A count of existing branches (e.g. *"4 branches"*).

**[Screenshot: Branch card header with institution pills and branch count]**

---

### 2.2 Adding a Branch via IFSC Lookup

Branches are identified by their **IFSC code** (11-character alphanumeric code issued by the RBI). The system auto-fills branch details by looking up the IFSC code against a public registry.

**Steps:**

1. Type the 11-character IFSC code in the **IFSC Code** field (auto-converted to uppercase).
2. Click **Lookup** or press **Enter**.
3. The system contacts the IFSC lookup API. A spinner shows while loading.
4. If the code is valid, two additional fields appear:
   - **Branch Name** (auto-filled from the registry)
   - **Address** (auto-filled from the registry)
5. Review the auto-filled values. You may edit them if needed.
6. Click **Add / Update Branch** to save.

**[Screenshot: IFSC field filled in, Lookup button highlighted]**

**[Screenshot: Branch Name and Address fields revealed after successful lookup]**

On success, a green banner confirms *"Branch saved successfully!"*, the form clears, and the new branch appears in the branch list below.

---

### 2.3 IFSC Lookup Errors

| Error message | Cause | Action |
|---|---|---|
| *IFSC Invalid, Please Check* | Code is not 11 characters | Verify and re-enter the IFSC code |
| *IFSC not found* | Code is 11 characters but not in the registry | Double-check the code with the bank |
| *Lookup failed. Check your connection.* | Network error during lookup | Check internet connectivity and retry |

**[Screenshot: Red error banner below IFSC field]**

---

### 2.4 Updating an Existing Branch

If you enter an IFSC code that **already exists** for this institution, clicking **Add / Update Branch** will update the branch name and address — it will not create a duplicate. This is handled automatically by the system.

---

### 2.5 Branch List Table

All branches saved for the selected institution are shown in a table with the following columns:

| # | IFSC Code | Branch Name | Address |
|---|---|---|---|
| Row number | 11-char IFSC in indigo bold monospace | Branch name | Full address |

**[Screenshot: Branch list table with multiple branches]**

If no branches exist yet, the table area shows an empty state message: *"No branches yet. Enter an IFSC code above to add one."*

**[Screenshot: Empty branch state with dashed border and message]**

---

## Common Workflows

### Add a brand-new institution with branches

1. Open the page — form is in Add/Find mode.
2. Fill in Institution Name, Short Name, Institution Type. Optionally add Statement Email.
3. Check the live search results. If the institution already exists, click it to load it instead.
4. If it is genuinely new, click **Save Institution**.
5. The Branches section now appears. Enter an IFSC code, click **Lookup**, verify the details, and click **Add / Update Branch**.
6. Repeat step 5 for each branch.

### Find and update an existing institution

1. Start typing the institution name (or short name, or email) in the form.
2. Click the matching row in the search results panel.
3. Edit the required fields.
4. Click **Update Institution**.

### Add a new branch to an existing institution

1. Load the institution as above.
2. Scroll to the Branches section.
3. Enter the IFSC code, click **Lookup**, confirm details, click **Add / Update Branch**.

---

## Access & Permissions

- **View access** — Can see the page and browse institutions and branches.
- **Edit access** — Can create new institutions and add branches.
- **Admin access** — Full access including updates.

If you see a *"Forbidden"* error when trying to save, contact your system administrator to review your permissions for the Finance module.

---

## Frequently Asked Questions

**Q: Can I delete an institution or branch?**  
A: Deletion is not available on this page to protect data integrity. Contact a system administrator if a record needs to be removed.

**Q: What is the IFSC code?**  
A: IFSC (Indian Financial System Code) is an 11-character alphanumeric code that uniquely identifies a bank branch in India. It is printed on cheque books and available on the bank's website.

**Q: The IFSC lookup returned an old address. Can I correct it?**  
A: Yes. After the lookup fills in the address, you can manually edit it in the Address field before clicking **Add / Update Branch**.

**Q: Why does the Institution Type dropdown appear empty?**  
A: The dropdown is populated from the system's list of values (LOV). If it is empty, the LOV data may not have loaded — try refreshing the page. If the problem persists, contact your administrator.

---

*© KSV Associates. Internal use only.*
