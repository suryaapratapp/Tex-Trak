# Tex-Trak: Training Guide

Tex-Trak tracks products through their life: where they are, what state they are in, and whether they reached the right place. This guide tells each kind of user what to do so everything works properly.

Support: **surya@circai.co.uk**

---

## 1. Who does what

| Role | Who | What they do |
|---|---|---|
| **Super Admin** | Tex-Trak administrator (CIRCAI) | Sets up clients, sites, zones, RFID readers and trackers. Creates the first account for each client. |
| **Client admin** | A manager at the client (for example Synergy) | Creates accounts for their own staff and chooses what each person can do. Manages labels, locations and reports. |
| **Staff** | Fitters, drivers, ward and plant staff | Scan and record work. They only see the features they were given. |

**Customer accounts.** A client's customers can have their own sign-in. In Super Admin → Clients choose *New client*, switch to **Customer (receives shipments)**, choose the client they receive from, and give them a name, username and password. Their account can only see shipments booked to them. When the client books a shipment they choose the customer in **Customer account**. The customer accepts it by scanning or confirming, with name and signature, and the shipment updates automatically. They must also give the barcode of any one product on the delivery (by camera or typed from the label), unless the shipment has no product records or nothing arrived. A client admin can also create and look after their own customers from **Team → Your customers**. Customer accounts can never add team members. **Delivery links.** Each shipment has a secret link (`/?track=…`) that opens the customer's live map and confirmation page with no sign-in. On the shipment, **Customer link** has Copy link, Copy formatted email and Preview email. Give them the *Delivery guide* (in their **Help and training**).

A client admin can never give someone more than the client itself has. If a feature is removed from a client, its staff lose it too.

---

## 2. Set-up checklist (Super Admin)

Do these in order. Each step needs the one before it.

1. **Sign in** with your username and password. (The one-time Super Admin set-up link has been removed from the sign-in page.)
2. **Create the client.** Super Admin → Clients → *New client*. Choose what the client can use (curtains, laundry, equipment, shipments, recycling) and give them an administrator (name, username, password). Copy the password now: it is shown once.
3. **Give the client admin their details.** They sign in and open **Team** to create their own staff.
4. **Add sites** (Super Admin → Sites): hospitals, decon plants, recyclers, ports. Use *Find on map* to fill in coordinates from an address or postcode. Choose which client owns the site, or leave it *Shared*.
5. **Add zones** (Super Admin → RFID readers → Zones): the rooms of a site, for example *Goods-in dock*, *Clean store*, *Ward 3*, *Dirty utility*. Pick what happens there (see section 6).
6. **Add RFID readers** (same page): code, where it is, and the zone it watches.
7. **Connect each reader** (section 6).
8. **Import the item list** (Inventory → Import Excel or CSV). Readers can only move items that are on the list.
9. **Register trackers** (Super Admin → Trackers) for vehicles (section 7).
10. **Curtains (Synergy):** import locations and generate labels (section 4).
11. **Switch the top bar to Live data.** *Demo data* shows a built-in example day for demonstrations only.

---

## 3. Everyone: signing in and the Android app

A new account sees **Help and training** highlighted in the menu, with a banner, until they open it. The guide shows only the chapters for the modules that person can open. An alert (and, for people without Alerts, a banner) also asks them to change the password the administrator chose, with a button to the change-password form.

**Finding your way.** Press **Search or jump to…** at the top of any screen (or **Ctrl + K**, or the **/** key) and type a few letters, such as *ward*, *register* or *password*. Choose a page with the arrow keys and Enter, or tap it. **Help and training** has its own search box.

**Web:** open the Tex-Trak address and sign in. Use *Show* to check your password as you type.

**Android app:**
1. Copy `Tex-Trak-Synergy.apk` to the phone and open it. Allow *install unknown apps* when asked.
2. Sign in. The first sign-in needs internet.
3. Allow **location** when asked. Choose *While using the app* or *Allow*.
4. Set a **quick PIN** (4 to 6 digits). It opens the app quickly, even with no signal.
5. In Android settings, set Tex-Trak battery use to **Unrestricted**, so tracking keeps working with the screen off.

**What you will see:** a strip at the top says *You are offline* or *Sending N scans*. Tap it to see every scan.

If you forget your PIN, choose *Forgot your PIN? Sign in again*. You need internet for that.

---

## 4. Curtains (QR) for Synergy

### Before the first job (client admin)

![Locations opens as a list. Each location has Ward chart, Dashboard, Set up wards and bays, and Edit (example data)](/guide/locations.png)

![Register labels: choose the product type, then scan or type each label (example data)](/guide/register.png)
1. **Set up wards and bays.** Open **Curtains → Locations**. It opens with a list of your locations. Press **Set up wards and bays** on a location (or **Add location** for a new one). Add the hospital, then press **Add ward**: choose the floor, name the ward and say how many bays it has. **Items in each bay** says how many curtains a bay holds (1 unless you change it). In each ward, **+ Bays** adds more, **Items per bay** changes how many every bay holds (or tap one bay to change only that one), **Rename** changes its name or floor, and the small cross removes an empty bay. A bay or ward with a curtain in it cannot be removed, and a hospital with curtain records is kept. Press **Finish set-up** when done. You can still add many bays at once under *Import or export a list (Excel or CSV)* with the columns `Hospital, Code, Floor, Ward, Bay, Items` (`Code` and `Items` are optional).
2. **Generate labels.** Curtains → Register labels → *Generate QR codes*. If you have different kinds of curtain, write the **Product type** (for example *Bed screen* or *Privacy curtain*). It is optional and defaults to *Curtain*.
   - Product code and name, how many (up to 50,000).
   - Check the code format (prefix, letters, digits). Press *Save format* if you changed it.
   - Choose **Yes, register them** so fitters can use the labels straight away.
   - Print a sheet (28 × 34 mm labels) or download the codes as Excel or CSV for a label printer. Printing is done from a computer.
3. **Register what you already have.** *Register labels* has an optional **Product type** box, then you scan each label, paste a list, or press **Import codes from Excel or CSV** (the first column, or the column headed Code). The type applies to every label in that run, and shows in Products (with a filter) and in Reports. Registering a taken-down curtain again with a new type changes its type; left empty, it keeps the old one.
4. **Change-due time.** In *Register labels* or in the generator, set *Change due after (days)*. The default is 7.

### The ward chart (fitters)

![The ward chart: every bay on a floor. Green is hanging, amber is due soon, red is overdue (example data)](/guide/chart.png)
**Curtains → Locations** draws each floor as a plan: wards are rooms along a main corridor, and each box in a room is a bay. Green is up to date, amber needs changing within 2 days, red is overdue and a dashed box is empty. A bay that holds more than one curtain shows how many are in it, such as *1 of 2*, and takes the colour of its most urgent curtain.

- **Hang a curtain:** tap an empty bay, then scan the curtain. Or scan the curtain first with **Scan any curtain** and tap the bay it goes in.
- **Take one down:** tap the bay, press **Take down or swap**, choose the reason, then scan the curtain that is hanging there. A different curtain is refused.
- **Swap:** straight after taking one down, scan the replacement, or close to leave the bay empty.
- **Find one:** scan any hanging curtain to open its bay.

You need the permission for installing or taking down to do either. A bay takes curtains until it is full. You can also use the **Install** and **Take down** screens below.

### Fitters: hanging a curtain

![Hang a curtain, step 1: scan or type the code, or press the small camera button (example data)](/guide/hang.png)
1. Open **Install** (the **Hang** tab).
2. **Scan the curtain**: press the camera button, or type the code and press *Next*. A label that is not registered is refused; register it on **Register** first.
3. **Tap the bay it is going in** on the ward chart. Choose the hospital and floor first if you have more than one. A full bay is refused.

### Fitters: taking down and swapping

![Take down: scan the curtain coming down, then say why (example data)](/guide/takedown.png)
1. Open **Take down**.
2. **Scan the curtain coming down**, or type its code. If the label cannot be read, find its bay on the **Ward chart**.
3. Choose the reason (*Expired*, *Soiled* or *Damaged*), add a note if useful, and press **Take down**.
4. **Scan the replacement**: it goes in the same bay. Or choose *No replacement*.

To take down several at once, open *Take down several from one ward*, tick them, choose the reason and take them down.

The tabs at the top of the curtain screens move between **Hang**, **Take down**, **Ward chart** and **Register** (you see the ones your account can use). The Dashboard shows a *Getting started* list until the first curtain is hanging. *Due soon* means within 2 days everywhere.

### Messages you may see
| Message | What to do |
|---|---|
| *is not registered* | The label has not been registered. Ask your admin to register it. |
| *is already installed at…* | Someone already fitted it. Check the code. |
| *already has … Take it down first* or *is full* | There is no room in that bay. Take a curtain down first, or ask your administrator to raise the number of items it holds. |
| *Choose the ward and bay* | Every curtain goes into a bay. If you chose one, it may have just been removed from the chart. |
| *was taken down. Register it again* | It came down earlier. Register it again once it is back in stock. |
| *saved on this phone* | You are offline. It will send automatically. |

### Your locations and the Live map (client admin)
- **Add a location:** open **Live map** and press **Add location**, then click the map where it is, or choose *Use an address instead*. You can also add one under **Sites**, or from **New shipment**. Give it a name and type, and check the pin and radius. The radius is how close a tracker must be to count as arrived. Ports and incinerators are added by Tex-Trak.
- **Link curtain wards:** under *Curtain location*, choose a hospital, or create one with the same name. You can also do this from **Curtains → Locations → Set up → Name and map position**.
- **Change or remove:** use **Sites**. A site used by deliveries, RFID readers or item records cannot be removed. Moving a site or changing its radius also changes where past and future deliveries are drawn, and when arrival is noticed.
- **Location dashboard:** click a pin or a name on the Live map. It shows curtains hanging, overdue and due soon, a view of the building ward by ward, the floor plan, work over eight weeks, shipments to and from there, and where it is. A red number on a pin means curtains there are overdue.
- **Full map:** press **Open full map**. The map only shows tabs for the kinds of device you actually have.

**Showing or hiding the Live map.** In **Super Admin → Clients**, each client has a **Live map** switch for everyone in it. Under *Accounts*, and on the **Team** page, each person has their own switch. The Super Admin can change any account; a client administrator can change their own staff. Hiding the map removes the screen from the menu and does not change any other access. It applies within about two minutes, or when the person comes back to Tex-Trak. It does not stop phone location recording.

### Checking the work (client admin)

![The curtain dashboard: totals and what to change first (example data)](/guide/dashboard.png)

![Reports: eight reports with filters and Excel or CSV export (example data)](/guide/reports.png)
- **Dashboard:** what is installed, overdue and due soon.
- **Products:** search and filter by code, status or hospital. Click a code to see its history.
- **Reports:** eight reports, each with filters for period, product type and hospital, and Excel or CSV export: *By product type* (stock, hanging, overdue, activity, average days hung and changed on time), *Hung and taken down*, *Overdue and due soon*, *Take-down reasons*, *Wards and bays*, *Week by week*, *Stock in hand* and *How long curtains hang*.

---

## 5. Working with no signal

The Android app works offline for Install, Take down and Register.

- The phone checks each scan against the list it last downloaded, shows the result at once and saves it.
- It sends saved scans when the signal returns, every 20 seconds and when you reopen the app. Nothing is counted twice, and the history keeps the real time.
- If the server refuses a scan later (for example the curtain was installed elsewhere meanwhile), the strip turns red. Tap it to see why, then *Try again* or *Remove*.
- **Download the list while you have signal.** Open Install once at the start of the day so the phone has the latest curtains and locations.
- **Before signing out,** check nothing is waiting to send.
- **If you are signed out while working,** for example because someone pressed *Sign out on every device* or your password was reset, Tex-Trak takes you to the sign-in page and says so. It checks when the server refuses a request, every two minutes and when you come back to it. Losing your connection does not sign you out. Curtain scans waiting to be sent stay on the device.

- **Sharing an account.** Several people can use the same username and password at the same time. **Sign out** ends only the phone or computer in your hand. **My account → Sign out on every device** ends them all, for example after a lost phone. Screens pick up other people's curtain scans within about 10 seconds. History shows the account's name, so people sharing one account cannot be told apart; give each person their own account if you need to know who did what.

Needs a connection: generating labels, importing locations, creating accounts, and changing settings.

---

## 6. RFID: tracking linen and other tagged items

### How it works
Every tagged item has a unique RFID tag (an *EPC*). A **reader** at a doorway reads tags that pass. The reader belongs to a **zone** (the room beyond the door). A read moves the item into that zone and updates its state, and is saved in the item's journey.

### What a zone's kind means
| Zone kind | An item read here becomes… |
|---|---|
| Dirty utility or cages | **In a dirty cage** |
| Washing or processing | **Processing** |
| Clean store | **In stock** (from processing, in transit or missing) |
| Ward or clinical area | **In use** (from in stock or clean) |
| Dock, outside, other | Location updates; state unchanged (a missing item is marked found) |

When washing finishes (processing to clean or in stock) the wash count goes up by one.

### Step 1: the item list
Inventory → **Import Excel or CSV** (or *Add item*). Columns:
`epc, qr, barcode, product, max_cycles, cycles, value`
Each item needs at least one of EPC, QR or barcode. A template can be downloaded on the page.

### Step 2: connect a reader
1. Super Admin → RFID readers. Add the reader (code, site, zone).
2. Press **Connect** on the reader. Copy the web address shown.
3. In the reader's own configuration page, set its **server / HTTP POST address** to that address.
4. Choose JSON, or the reader's default format. Tex-Trak understands most layouts (Impinj, Zebra, Chainway and similar), a plain list of tags, or text with one tag per line.
5. Test: present a known tag to the reader. Open **Facilities and floors**: the reader shows *Online* and the item moves.

Keep the address private. If it leaks, press **Replace the key** and update the reader.

No hardware yet? Use **Super Admin → RFID readers → Send a test read**.

### What to look for
- **Facilities and floors:** each zone with item counts, each reader's last read, and the latest reads.
- **Unknown tags:** tags read that are not on the item list. Add them to the list.
- **Missing items:** an item flagged missing that is read again is recorded as *found*.

### Handheld RFID and barcode scanners
Bluetooth or USB handhelds that type the code into the screen work in the **Scan station**: open it, scan, and the item is found by RFID tag, QR or barcode.

---

## 6a. Scan station (anyone with the Scan feature)

Scan station → **Any code**. Scan or type any code and Tex-Trak finds what it is:

| Code | What it shows | What you can do |
|---|---|---|
| Item (RFID tag, QR or barcode) | Product, state, washes | Issue to ward, mark soiled, load in cage, back in stock, report lost |
| Shipment (`SHP-1001`) | Route, items | Dispatch, or receive and count |
| Curtain | Status and place | Go to Install or Take down |
| Equipment (`SC-004`) | Holder, battery | Check out / return |

Camera scanning reads QR codes and common barcodes. You can also use a Bluetooth or USB scanner, including a finger-worn **ring scanner**, or type the code.

1. Press the **camera button** next to the code box (or **Start camera**) and point it at the label. On a phone the camera fills the screen.
2. Press **Close camera** when you have finished. In a one-scan step it closes by itself once the code is accepted; a rejected code keeps it open so you can try again.

**Tap-free** is the switch above every scan box, remembered on each phone.
- **On:** a camera or ring-scanner scan is logged straight away. A scanner does not need to send Enter, and you do not need to tap a box first. A code typed by hand is logged once it matches a registered code that no other code continues; otherwise press Enter or the button.
- **Off:** the scan only fills the box. Check it, then press the button.

**Only registered curtains are accepted.** Any other code is refused with the error sound, including when the phone is offline (it then checks the list it last downloaded). Add new labels on **Register**.

| Sound | Meaning |
|---|---|
| **A bright, rising two-note chime** | The scan was accepted. |
| **A long, low, rough double buzz, with a long vibration** | The scan was refused. Read the red message on the screen. |

Try both under **My account → Scan sounds**. Turn the volume up; on an iPhone also switch silent mode off. Sound starts after your first touch or scan.

**Getting the camera to read a code.** Put the code inside the box. The camera tries close-ups by itself, and if nothing reads after a few seconds it zooms in step by step and shows tips. To zoom yourself, use **−** and **+**, the slider, or pinch the picture; the camera then stays where you put it. Press the sparkle button to hand it back. Where the phone supports it, you can tap the picture to refocus and use the torch button. If a code still will not read, type it instead.

Every scan is saved to a shared scan log.

---

## 6b. Warehouse: stock for any product (QR, barcode, RFID)

A general stock system, separate from Synergy's curtains. Super Admin switches it on per client (Super Admin, Clients, features, **Warehouse**). Staff then get the screens their role allows.

**Set up once** (Items and Locations screens)
1. **Locations**: add shelves, bins and zones, or import a CSV. Each has a short code, such as `A-01-03`. Optional capacity warns when a shelf is nearly full.
2. **Items**: add products with a SKU, name and, if they have one, a barcode. Set the reorder level, usual order size, supplier lead time, cost, and whether it has an expiry date. Import a CSV for many items, then **Import stock** to load opening quantities.
3. **Labels**: print QR labels for shelves and items. Existing barcodes need no new label.

**Every day**
| Screen | What it does |
|---|---|
| Smart scan | Scan anything. Items show stock by shelf, lot and expiry, with advice. Shelves show their contents. Order slips open the order. |
| Goods in | Scan items, choose the shelf, lot, expiry and condition (good, hold, to repair, beyond repair). One receipt can hold many lines. |
| Goods out | Take stock out for a sale, production, sample, disposal or return to supplier. Picks soonest expiry first. |
| Pack order | Pick items for a customer. Stock leaves the shelf and is kept against the order. |
| Orders | Print the packing slip, dispatch, or unpack. |
| Unpack | Take items back out of a packed order. Each returns to its original shelf, or goes on hold or to repair. A dispatched order cannot be unpacked. |
| Move | Shelf to shelf, keeping lot and expiry. |
| Damage and repair | Damaged (repairable or not), hold and release, repaired, write off, correct a quantity. Write-offs and corrections need a reason. |
| Cycle count | Count a shelf. Differences are corrected and recorded. |
| Ledger | Every movement, who and when. Cannot be edited. Export to CSV. |
| Insights | Reorder suggestions, expiry watch, what moves and what sits, space, count accuracy and unusual adjustments. |

**Good to know**
- Expired, held and damaged stock is never picked.
- Saving the same screen twice (for example after a poor signal) cannot double-count.
- Codes: our own QR labels start `WH:`. Barcodes work with or without leading zeros. Extra codes (case barcodes, RFID tags) can be added to an item and scanning any of them finds it.
- An RFID handheld that types into a field works like a keyboard scanner.
- **Offline:** Goods in, Goods out, Pack order, Move, Damage and repair, and Cycle count keep working with no signal. They are saved on the device, the screen shows the result straight away, and they are sent in order when the connection returns. A banner shows what is waiting. If the server refuses one (for example, someone else took the stock first) it is shown with *Try again* and *Discard*. Orders, the ledger, unpacking, dispatch, imports and item or location edits need a connection. The shelf and item list is saved on the device each time it loads, so connect once first.

## 7. Vehicle tracking with the Teltonika TAT240

### Register the tracker
Super Admin → Trackers → **Add**. Enter the 15-digit **IMEI** (printed on the device), a name such as *Van 3*, and the client it belongs to. A tracker can only send data once it is registered and switched on.

### Configure the device (Teltonika Configurator)
| Setting | Value |
|---|---|
| Server | `textrak-gateway.fly.dev` (or the address your administrator gives) |
| Port | `5027` |
| Protocol | TCP |
| Codec | Codec 8 Extended |
| Record interval | **360 seconds (6 minutes)** for moving and stationary |
| APN | From the SIM provider |

Use 360 seconds. Shorter intervals drain the battery quickly. Take the device outside with open sky: the first fix can take a few minutes.

### See it
Set the top bar to **Live data** and open **Live map**. The filters across the top show only what your client has: **GNSS trackers**, **Vehicles** and **People**. Tick any mix of them, or use *Show all* and *Clear*; the screen remembers your choice. A person is one entry, whether they are on a phone, a computer browser or both: a small phone or laptop icon on their pin and in the list says which.

**Route history.** Click a vehicle or person on the Live map (or press *Route* on **Device status**). Choose a day with the date box, the arrows, or *Today / Yesterday / 2 days ago*. The map draws that day's route with a green start and a red end, and shows the distance, time moving, first and last point and top speed. *Download day (CSV)* saves the points.

**How long it is kept.** Full detail (speed, battery, signal, GPS status) is kept for **30 days**. After 30 days only the coordinates (time, latitude, longitude) are kept, and readings that never had a GPS fix are removed. This runs by itself every night.

### Is it working? Device status
Super Admin → **Device status** lists every tracker, phone and RFID reader with *Online*, *Quiet*, *Offline* or *Never seen*, when it was last heard, GPS state, battery and signal. A vehicle tracker is online if it reported in the last 15 minutes (it reports every 6). A phone is online if it reported in the last 10. A reader is online if it read something in the last 15 minutes, *Quiet* if not for a while (normal for a quiet doorway) and *Offline* after a day. **Alerts** raises these automatically.

**Reading the device cards.** Each device says three separate things: **Connection** (when it last reported), **Position** (when it last had a real GPS fix) and its **Rhythm** (how often it really reports, worked out from its own recent reports). A device is *Working* when it is connected and has a live position, *Connected, no GPS* when it is alive but cannot see satellites (it then repeats its last known place), and *Offline* when it has not reported for longer than its own rhythm allows. A tracker that reports every 2 hours is therefore still *online* 3 hours after its last report.

**A tracker that reports only every 2 hours with no new position.** This is a tracker that is **sleeping because it is still**: the TAT240 wakes on a timer to send a status report, and only records often once it moves. If it also says *no GPS fix*, it is indoors or under cover and has nothing new to report. Take it outside with open sky, or drive it. To get frequent updates, check its sleep and data-sending settings in the Teltonika Configurator (see the TAT240 setup guide).

### One-time gateway set-up (administrator)
The gateway receives raw TCP from trackers. It runs on Fly.io. Run once:
```
supabase secrets set INGEST_TOKEN=<long random string> --project-ref qhxdqgkpebmpzzuzqcla
cd gateway && fly secrets set INGEST_TOKEN=<the same string> && fly deploy
fly ips allocate-v4
```
Check with `fly status` and `fly logs`: it should say *listening on :5027*, then *login* with the device's IMEI.

---

## 8. Phones and browsers as trackers

When a user signs in on the **Android app** and allows location:
- The phone is recorded under **Super Admin → Trackers** as a *Phone*, **named after the username**.
- If someone else signs in on the same phone, it is renamed to that person.
- Movement shows on **Live map**, including when the screen is locked (a notification stays on screen while recording).
- Location is saved on the phone when there is no signal, and sent later.
- It stops when the user signs out.

On a **computer's web browser** the same works while the page is open, if the user allows it. Browsers cannot track in the background. A browser's location belongs to the person signed in on it: someone else cannot report from it or take it over, and it leaves the live map when that person signs out.

**Privacy:** people are told what is recorded the first time they sign in, and can see the status in *My account*. Only administrators of the same client see the movement.

---

## 9. Shipments

Shipments → My shipments:
1. **Book:** tick the items going (at least one), choose the From and To sites from the lists, then optionally type, carrier and planned times. It gets a reference such as `SHP-1001`.
2. **Dispatch:** confirm it is loaded and packed (in the app or by scanning the reference).
3. **On the way:** add updates or report a delay. For a tracked delivery, History also records the tracker's position by itself at about 25%, 50% and 75% of the way (straight-line distance from From to To). If the tracker was silent past a mark, only the furthest one reached is recorded.
4. **Receive:** enter how many items arrived. A different number is recorded as a problem; a problem can be marked resolved.

Every step is kept in the shipment's history. **Laundry arrivals** shows what is arriving, and what is on the shelves.

---

## 10. Reporting

- **Recycling proof:** shows whether a recycling load reached the recycler or went to a port or incinerator. *Print evidence* prints a one-page certificate.
- **Impact:** carbon and water savings from reuse.
- **Alerts and Intelligence:** problems that need attention and what to do first.

Demonstration pages are labelled **Demo data** until they are connected to live readers and trackers.

---

## 10a. Editing what you have added (Super Admin)

Every list in Super Admin has a pencil to **edit** and a bin to **remove**: clients (*Edit details*, features, switch off), sites (name, type, owner, address, coordinates, radius, floors), zones, RFID readers, trackers (name, model, serial, client) and vehicles (registration, driver, role, the tracker fitted, client). Press **Add** to open the form and **Close** to shut it. Removing a tracker keeps its route history.

## 10b. Demo data and Live data

Super Admin can switch the top bar between **Live data** (your real clients, devices and scans) and **Demo data** (a built-in example day for showing the product). They are completely separate: Demo never shows real records and Live never shows example ones. Demo pages carry an amber **Demo data** label. Pages that only exist as an example (Intelligence, Daily flow, Community assets, Recycling proof, Impact) appear in Demo only until they are fed by live data. Clients always see Live data.

## 11. If something does not work

| Problem | Check |
|---|---|
| Cannot sign in | Username and password (use *Show*). A switched-off account must be switched on by an admin. Contact support. |
| Cannot create an account | A red message above the button says why: name, username (3 to 24 characters, no spaces), password (8+ characters), or what the person can do. |
| Scan says *not registered* | The label is not registered yet (curtains), or the tag is not on the item list (RFID). |
| Phone says *offline* | Scans are safe. Reconnect and they send. Tap the strip to see. |
| RFID item does not move | Is the reader added with a zone? Is it connected (address correct)? Is the tag on the item list? Look at *Latest reads* and *Unknown tags*. |
| Reader shows *Off* | It has not sent anything yet. Check its server address and its power or network. |
| Tracker not on the map | Is the IMEI registered and switched on? Is the gateway running (`fly logs`)? Wait for one 6-minute interval. |
| Phone not on the map | Did the user allow location? Is battery set to *Unrestricted*? Is the app signed in? See *My account* for the status. |
| A page says *Demo data* | Set the top bar to *Live data* (Super Admin), or the page is not connected to live data yet. |

For anything else: **surya@circai.co.uk**.

## 12. Excel and CSV files

Every list you can import or export works as an **Excel (.xlsx)** file or a **CSV** file: locations, products, reports, label codes, route days, stock items, stock locations, the stock ledger and reorder lists. Wherever you see **Export** or **Template**, there is an *Excel* button and a *CSV* button.

- **Importing:** choose an Excel or CSV file. For Excel, the first sheet is read and the first row must be the headings in the template. Dates in Excel date cells are read as `2026-12-31`. Older `.xls` files are not accepted: in Excel use *Save As* and choose *Excel Workbook (.xlsx)*.
- **Text stays text.** Codes such as `007` keep their zeros in Excel exports, and nothing typed into Tex-Trak can run as a formula when you open a file.
- **Size.** Lists up to 25 MB, 100,000 rows and 300 columns can be read.
- **Items per bay.** In the locations list, the optional **Items** column says how many curtains each bay holds (1 when left out). To change it later, open a bay and use the **+** and **−** buttons under *Curtains this bay holds* (people who manage the wards see them), or press *Set up* then *Items per bay* for a ward or *Items per bay, whole hospital*.
