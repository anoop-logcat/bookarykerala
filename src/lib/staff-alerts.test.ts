import { describe, expect, it } from "vitest";
import { isStaffAlert, staffAlertTab } from "./staff-alerts";

describe("staff alerts", () => {
  it("treats new suggestions and rental requests as librarian alerts", () => {
    expect(isStaffAlert("suggestion_new")).toBe(true);
    expect(isStaffAlert("rental_request")).toBe(true);
    expect(isStaffAlert("return_requested")).toBe(true);
  });

  it("alerts librarians when a reader cancels a request", () => {
    expect(isStaffAlert("rental_cancelled")).toBe(true);
    expect(staffAlertTab("rental_cancelled")).toBe("rentals");
  });

  it("does not treat a reader's own updates as librarian alerts", () => {
    expect(isStaffAlert("rental_status", "/profile")).toBe(false);
    expect(isStaffAlert("suggestion_decided", null)).toBe(false);
  });

  it("opens Suggestions for a suggestion and Rentals for the rest", () => {
    expect(staffAlertTab("suggestion_new")).toBe("suggestions");
    expect(staffAlertTab("rental_request")).toBe("rentals");
    expect(staffAlertTab("return_requested")).toBe("rentals");
  });
});
