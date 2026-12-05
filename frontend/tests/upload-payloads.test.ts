/** Upload payload tests — every multipart endpoint must send real `FormData`.
 *
 * These call the REAL API-client modules (only `@/lib/api` is mocked, so the
 * request options are captured verbatim). They lock in the contract that the
 * backend expects: FastAPI reads these routes with `File()` / `Form()`, so
 * the body must be `multipart/form-data`, never JSON.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetchMock = vi.fn();

vi.mock("@/lib/api", () => ({
  TOKEN_STORAGE_KEY: "seva_token",
  getStoredToken: () => localStorage.getItem("seva_token"),
  setStoredToken: () => {},
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
  apiFetch: (...args: unknown[]) => apiFetchMock(...args),
}));

import { classifyImage, createDonation } from "@/lib/donation-api";
import { applyOrganization } from "@/lib/organization-api";
import { submitPayment, submitUpiSetup } from "@/lib/workflow-api";

/** The path + options of the n-th apiFetch call (`apiFetch(path, options)`). */
function optionsOf(index = 0): { path: string; options: Record<string, unknown> } {
  const [path, options] = apiFetchMock.mock.calls[index] as [
    string,
    Record<string, unknown>,
  ];
  return { path, options };
}

function bodyOf(index = 0): FormData {
  return optionsOf(index).options.body as FormData;
}

function imageFile(name = "photo.jpg"): File {
  return new File(["fake-image-bytes"], name, { type: "image/jpeg" });
}

function pdfFile(name = "registration.pdf"): File {
  return new File(["%PDF-1.4 fake"], name, { type: "application/pdf" });
}

beforeEach(() => {
  apiFetchMock.mockReset();
  apiFetchMock.mockResolvedValue({});
});

describe("Donation uploads", () => {
  it("sends the donation as multipart FormData, not JSON", async () => {
    await createDonation({
      title: "Winter jackets",
      category_id: "cat-clothing",
      quantity: 5,
      unit: "pieces",
      pickup_area: "Green Park",
      location_consent: false,
      images: [imageFile()],
    });

    const { path, options } = optionsOf();
    expect(path).toBe("/api/donations");
    expect(options.method).toBe("POST");
    expect(options.json).toBe(false);
    expect(options.body).toBeInstanceOf(FormData);
    // The regression: JSON-encoding FormData yields "{}" and drops all fields.
    expect(JSON.stringify(options.body)).toBe("{}");
  });

  it("carries the donation fields and images in the FormData body", async () => {
    await createDonation({
      title: "Winter jackets",
      category_id: "cat-clothing",
      quantity: 5,
      unit: "pieces",
      pickup_area: "Green Park",
      location_consent: false,
      images: [imageFile("first.jpg"), imageFile("second.jpg")],
    });

    const body = bodyOf();
    expect(body.get("title")).toBe("Winter jackets");
    expect(body.get("category_id")).toBe("cat-clothing");
    expect(body.get("quantity")).toBe("5");
    expect(body.get("unit")).toBe("pieces");
    expect(body.get("pickup_area")).toBe("Green Park");
    expect(body.getAll("images")).toHaveLength(2);
  });

  it("keeps the primary (first) image first so classification targets it", async () => {
    await createDonation({
      title: "Rice bags",
      category_id: "cat-grains",
      quantity: 10,
      unit: "kg",
      pickup_area: "Green Park",
      location_consent: false,
      images: [imageFile("primary.jpg"), imageFile("supporting.jpg")],
    });

    const files = bodyOf().getAll("images") as File[];
    expect(files[0].name).toBe("primary.jpg");
    expect(files[1].name).toBe("supporting.jpg");
  });

  it("sends the classification image as multipart FormData", async () => {
    await classifyImage(imageFile());

    const { path, options } = optionsOf();
    expect(path).toBe("/api/classify");
    expect(options.method).toBe("POST");
    expect(options.json).toBe(false);
    expect(options.body).toBeInstanceOf(FormData);
    expect((options.body as FormData).get("image")).toBeInstanceOf(File);
  });
});

describe("Organization application upload", () => {
  it("sends the verification document as multipart FormData", async () => {
    await applyOrganization({
      name: "Hope Charitable Trust",
      location_consent: false,
      document: pdfFile(),
    });

    const { path, options } = optionsOf();
    expect(path).toBe("/api/organizations/apply");
    expect(options.method).toBe("POST");
    expect(options.json).toBe(false);
    expect(options.body).toBeInstanceOf(FormData);
    expect((options.body as FormData).get("document")).toBeInstanceOf(File);
    expect((options.body as FormData).get("name")).toBe("Hope Charitable Trust");
  });
});

describe("Payment uploads", () => {
  it("sends the UPI setup (and optional QR) as multipart FormData", async () => {
    await submitUpiSetup("hopetrust@okbank", imageFile("qr.png"));

    const { path, options } = optionsOf();
    expect(path).toBe("/api/payments/setup");
    expect(options.method).toBe("POST");
    expect(options.json).toBe(false);
    expect(options.body).toBeInstanceOf(FormData);
    expect((options.body as FormData).get("upi_id")).toBe("hopetrust@okbank");
    expect((options.body as FormData).get("qr_image")).toBeInstanceOf(File);
  });

  it("sends the payment receipt as multipart FormData", async () => {
    await submitPayment({
      donation_id: "d-1",
      organization_id: "org-1",
      transaction_reference: "REF12345678",
      amount: 500,
      receipt: imageFile("receipt.jpg"),
    });

    const { path, options } = optionsOf();
    expect(path).toBe("/api/payments");
    expect(options.method).toBe("POST");
    expect(options.json).toBe(false);
    expect(options.body).toBeInstanceOf(FormData);

    const body = options.body as FormData;
    expect(body.get("donation_id")).toBe("d-1");
    expect(body.get("organization_id")).toBe("org-1");
    expect(body.get("transaction_reference")).toBe("REF12345678");
    expect(body.get("amount")).toBe("500");
    expect(body.get("receipt")).toBeInstanceOf(File);
  });
});
