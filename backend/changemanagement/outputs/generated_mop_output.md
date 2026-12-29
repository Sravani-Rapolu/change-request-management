# PART 1: METHOD OF PROCEDURE (FINAL DOCUMENT)

## 1. Change Summary

This change adds a TXT record to the don.com DNS zone to support Fastly CDN domain delegation. The TXT record with value "fastly-domain-delegation-830150-2024117" will be added to the root (@) of the domain with a TTL of 3600 seconds. This record is required for Fastly to validate domain ownership and enable CDN services. The change will be implemented in the Production environment during the scheduled maintenance window on 2026-06-15 from 02:00-04:00 UTC under Change Request CRQ000000612847.

**Change ID:** CRQ000000612847  
**Environment:** Production  
**Scheduled Window:** 2026-06-15 02:00-04:00 UTC  
**Point of Contact:** Ravi Chandra (ravi.chandra1@lumen.com)

---

## 2. Device Details

**DNS Management System:**
- Tool: DMS (Domain Management System)
- Domain: don.com
- Zone Type: Public Zone

---

## 3. Pre-Checks

1. **Verify current DNS zone configuration**
   - Access DMS tool and navigate to DNS section
   - Search for domain "don.com"
   - Document current TXT records in the zone
   - **Expected Result:** Domain don.com exists and is accessible in DMS

2. **Verify TXT record does not already exist**
   - Check for existing TXT record with hostname "@" containing "fastly-domain-delegation"
   - **Expected Result:** No conflicting TXT record exists

3. **Verify zone location and whois information**
   - Confirm zone location: DMS / Incognito / IPAN
   - Run whois lookup for don.com
   - **Expected Result:** Domain name resolves with authoritative nameservers (authns1.qwest.net, authns2.qwest.net or similar)

4. **Verify access credentials**
   - Confirm CUID credentials are available
   - Confirm VPN/RSA token or Microsoft authentication is functional
   - **Expected Result:** Successful authentication to DMS tool

5. **Document current zone serial number**
   - Note the current SOA serial number for the don.com zone
   - **Expected Result:** Serial number documented for rollback reference

---

## 4. Implementation Steps

1. **Open the DMS tool**
   - Navigate to DMS portal
   - Enter CUID as username
   - Enter VPN PIN+RSA token for password OR system password with Microsoft authentication
   - Click on "DNS"

2. **Navigate to the target domain**
   - On the Domains tab, search for the domain "don.com"
   - Select the Public Zone
   - Click on "Edit Zone"

3. **Add the TXT record**
   - In the Resource Records section, add a new record with the following details:
     - **Owner:** @
     - **TTL:** 3600
     - **Class:** IN
     - **Type:** TXT
     - **Resource Data:** fastly-domain-delegation-830150-2024117
     - **Comments:** CRQ000000612847 - Add Fastly CDN delegation record
   - **Expected Result:** New TXT record appears in the resource records list

4. **Review changes**
   - Verify all entered information is correct:
     - Hostname: @
     - TTL: 3600
     - Type: TXT
     - Value: fastly-domain-delegation-830150-2024117
   - **Expected Result:** All fields match the change request specifications

5. **Save the changes**
   - Click the "Save" button at the top of the page
   - In the comments box, enter: "CRQ000000612847"
   - Click "Save" to commit changes
   - **Expected Result:** Changes saved successfully, confirmation message displayed

6. **Document transaction ID**
   - Copy the transaction ID string displayed at the top of the page
   - Paste the transaction ID into the CRQ000000612847 work notes
   - **Expected Result:** Transaction ID captured for audit trail

---

## 5. Validation Steps

1. **Verify record in DMS**
   - Refresh the don.com zone view in DMS
   - Confirm the TXT record appears with correct values:
     - Owner: @
     - TTL: 3600
     - Type: TXT
     - Value: fastly-domain-delegation-830150-2024117
   - **Expected Result:** Record visible in DMS with correct configuration

2. **Verify DNS propagation using nslookup**
   ```
   nslookup -type=TXT don.com
   ```
   - **Expected Result:** TXT record returns "fastly-domain-delegation-830150-2024117"

3. **Verify DNS propagation using dig**
   ```
   dig don.com TXT +short
   ```
   - **Expected Result:** Output includes "fastly-domain-delegation-830150-2024117"

4. **Verify against authoritative nameservers**
   ```
   dig @authns1.qwest.net don.com TXT +short
   dig @authns2.qwest.net don.com TXT +short
   ```
   - **Expected Result:** Both nameservers return the new TXT record

5. **Verify TTL value**
   ```
   dig don.com TXT | grep -A1 "ANSWER SECTION"
   ```
   - **Expected Result:** TTL shows 3600 seconds

6. **Update change request**
   - Paste validation results into CRQ000000612847
   - Update change status to "Implemented Successfully"
   - **Expected Result:** CRQ updated with validation evidence

---

## 6. Backout Plan

**Trigger Conditions:**
- TXT record causes DNS resolution issues
- Incorrect value was entered
- Fastly reports validation failure
- Any unexpected impact to don.com domain services

**Rollback Steps:**

1. **Access DMS tool**
   - Log into DMS using CUID credentials
   - Navigate to DNS section

2. **Locate the domain**
   - Search for domain "don.com"
   - Select Public Zone
   - Click "Edit Zone"

3. **Remove the TXT record**
   - Locate the TXT record with owner "@" and value "fastly-domain-delegation-830150-2024117"
   - Select the record and click "Delete"
   - In the comments box, enter: "CRQ000000612847 - Rollback"
   - Click "Save"

4. **Verify removal**
   ```
   nslookup -type=TXT don.com
   dig don.com TXT +short
   ```
   - **Expected Result:** TXT record no longer appears in DNS responses

5. **Document rollback**
   - Copy transaction ID from DMS
   - Update CRQ000000612847 with rollback details and reason
   - Notify Point of Contact (Ravi Chandra)

**Rollback Time Estimate:** 5-10 minutes

---

## 7. Communication Plan

**Before Change (30 minutes prior):**
- Send notification to Ravi Chandra (ravi.chandra1@lumen.com)
- Confirm readiness to proceed
- Verify no conflicting changes are scheduled

**During Change:**
- Update CRQ000000612847 at each major milestone:
  - Pre-checks completed
  - Implementation started
  - Record added and saved
  - Validation in progress

**After Change (Successful Implementation):**
- Send completion notification to Ravi Chandra (ravi.chandra1@lumen.com)
- Include transaction ID and validation results
- Update CRQ000000612847 status to "Implemented Successfully"
- Confirm Fastly can proceed with domain validation

**After Change (If Rollback Required):**
- Immediately notify Ravi Chandra (ravi.chandra1@lumen.com)
- Document reason for rollback in CRQ000000612847
- Schedule follow-up meeting to address issues
- Coordinate new implementation window if needed

---

# PART 2: IMPLEMENTER NOTES (DO NOT INCLUDE IN FINAL MOP)

## Notes and Assumptions

**Assumptions:**
1. The DMS tool is the authoritative DNS management system for don.com domain
2. CUID credentials have appropriate permissions to modify the don.com zone
3. The domain don.com is already configured in DMS and accessible
4. Authoritative nameservers for don.com are Lumen-managed (authns1.qwest.net, authns2.qwest.net or similar)
5. The Fastly delegation value "fastly-domain-delegation-830150-2024117" is correct and provided by Fastly
6. No other DNS changes are scheduled during the maintenance window
7. Standard DNS propagation time applies (typically 5-15 minutes with 3600 TTL)

**Dependencies:**
1. DMS tool availability during maintenance window
2. VPN/RSA token or Microsoft authentication access
3. Network connectivity to DMS portal
4. Authoritative nameservers operational and reachable

**Risks:**
1. **Low Risk:** TXT records typically do not impact existing DNS resolution
2. **Low Risk:** Incorrect value entry - mitigated by validation steps
3. **Low Risk:** DNS propagation delays - mitigated by checking authoritative nameservers directly
4. **Very Low Risk:** Zone corruption - DMS maintains transaction history for recovery

## Missing Information

**All required information provided.**

The change request contains all necessary details:
- Domain name (don.com)
- Record type (TXT)
- Hostname (@)
- Value (fastly-domain-delegation-830150-2024117)
- TTL (3600)
- Change ID (CRQ000000612847)
- Maintenance window (2026-06-15 02:00-04:00 UTC)
- Point of contact (Ravi Chandra - ravi.chandra1@lumen.com)

Historical examples provide sufficient procedural guidance for DMS tool usage and standard DNS record addition workflows.