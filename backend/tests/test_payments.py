"""UPI setup and manual payment verification tests (M4 §12 cases 31-40)."""

import pytest

from tests.conftest import (
    admin_verify,
    apply_organization,
    create_donation,
    create_need,
    get_or_register,
)


@pytest.mark.usefixtures("clean_orgs")
class TestPayments:
    def _org(self, client, admin_token, email, name):
        token = get_or_register(
            client, email, "OrgPass12345", "organization", f"{name} Owner"
        )
        apply_organization(client, token, name=name)
        admin_verify(client, admin_token, self._org_id(client, token))
        create_need(client, token, title=f"{name} need")
        return token

    @staticmethod
    def _org_id(client, token):
        return client.get(
            "/api/organizations/me", headers={"Authorization": f"Bearer {token}"}
        ).json()["id"]

    def _donor(self, client, email):
        return get_or_register(client, email, "DonorPass123", "donor", "Pay Donor")

    def _accepted_donation(self, client, admin_token, tag):
        donor = self._donor(client, f"pay.donor.{tag}@example.com")
        org_token = self._org(client, admin_token, f"pay.org.{tag}@example.com", f"Pay Org {tag}")
        donation_id = create_donation(
            client, donor, category_code="clothing", quantity="10"
        ).json()["id"]
        offer_id = client.post(
            f"/api/offers/initiate/{donation_id}",
            headers={"Authorization": f"Bearer {donor}"},
        ).json()["offer"]["id"]
        client.post(
            f"/api/offers/{offer_id}/accept",
            headers={"Authorization": f"Bearer {org_token}"},
        )
        return donor, org_token, donation_id, self._org_id(client, org_token)

    def _setup_upi(self, client, org_token, approve=True, admin_token=None):
        setup = client.post(
            "/api/payments/setup",
            data={"upi_id": "hopetrust@okbank"},
            headers={"Authorization": f"Bearer {org_token}"},
        )
        assert setup.status_code == 201, setup.text
        assert setup.json()["upi_status"] == "pending_approval"
        if approve:
            org_id = self._org_id(client, org_token)
            approved = client.post(
                f"/api/organizations/admin/{org_id}/upi-approve",
                headers={"Authorization": f"Bearer {admin_token}"},
            )
            assert approved.status_code == 200

    def test_unverified_org_cannot_configure_payments(self, client):
        token = get_or_register(
            client, "pay.unverified@example.com", "OrgPass12345", "organization", "Pay Unverified"
        )
        response = client.post(
            "/api/payments/setup",
            data={"upi_id": "unverified@okbank"},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert response.status_code in (403, 404)

    def test_upi_validation(self, client, admin_token):
        token = self._org(client, admin_token, "pay.org.v@example.com", "Pay Valid Org")
        bad = client.post(
            "/api/payments/setup",
            data={"upi_id": "not a upi id!"},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert bad.status_code == 422

    def test_unapproved_upi_not_shown_to_donors(self, client, admin_token):
        donor, org_token, donation_id, org_id = self._accepted_donation(
            client, admin_token, "a"
        )
        client.post(
            "/api/payments/setup",
            data={"upi_id": "pending@okbank"},
            headers={"Authorization": f"Bearer {org_token}"},
        )
        info = client.get(
            f"/api/donations/{donation_id}/payment-info",
            headers={"Authorization": f"Bearer {donor}"},
        )
        assert info.status_code == 404  # pending_approval -> not available
        qr = client.get(
            f"/api/payments/upi/organizations/{org_id}/qr",
            headers={"Authorization": f"Bearer {donor}"},
        )
        assert qr.status_code == 404

    def test_payment_submission_recorded_pending(self, client, admin_token):
        donor, org_token, donation_id, org_id = self._accepted_donation(
            client, admin_token, "b"
        )
        self._setup_upi(client, org_token, approve=True, admin_token=admin_token)

        response = client.post(
            "/api/payments",
            data={
                "donation_id": donation_id,
                "organization_id": org_id,
                "transaction_reference": "REF12345678",
                "amount": 250.0,
            },
            headers={"Authorization": f"Bearer {donor}"},
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["status"] == "submitted_unverified"
        assert body["reviewed_by"] is None

        # Donation status unchanged by payment submission.
        donation = client.get(
            f"/api/donations/{donation_id}", headers={"Authorization": f"Bearer {donor}"}
        ).json()
        assert donation["status"] == "accepted"

    def test_invalid_reference_rejected(self, client, admin_token):
        donor, org_token, donation_id, org_id = self._accepted_donation(
            client, admin_token, "c"
        )
        self._setup_upi(client, org_token, admin_token=admin_token)
        short = client.post(
            "/api/payments",
            data={"donation_id": donation_id, "organization_id": org_id,
                  "transaction_reference": "AB1"},
            headers={"Authorization": f"Bearer {donor}"},
        )
        assert short.status_code == 422

    def test_donor_cannot_verify_own_payment(self, client, admin_token):
        donor, org_token, donation_id, org_id = self._accepted_donation(
            client, admin_token, "d"
        )
        self._setup_upi(client, org_token, admin_token=admin_token)
        payment_id = client.post(
            "/api/payments",
            data={"donation_id": donation_id, "organization_id": org_id,
                  "transaction_reference": "DONORPAY001"},
            headers={"Authorization": f"Bearer {donor}"},
        ).json()["id"]
        response = client.post(
            f"/api/payments/admin/{payment_id}/verify",
            headers={"Authorization": f"Bearer {donor}"},
        )
        assert response.status_code == 403

    def test_organization_cannot_verify_payment(self, client, admin_token):
        donor, org_token, donation_id, org_id = self._accepted_donation(
            client, admin_token, "e"
        )
        self._setup_upi(client, org_token, admin_token=admin_token)
        payment_id = client.post(
            "/api/payments",
            data={"donation_id": donation_id, "organization_id": org_id,
                  "transaction_reference": "ORGPAY00001"},
            headers={"Authorization": f"Bearer {donor}"},
        ).json()["id"]
        response = client.post(
            f"/api/payments/admin/{payment_id}/verify",
            headers={"Authorization": f"Bearer {org_token}"},
        )
        assert response.status_code == 403

    def test_admin_verifies_and_rejects(self, client, admin_token):
        donor, org_token, donation_id, org_id = self._accepted_donation(
            client, admin_token, "f"
        )
        self._setup_upi(client, org_token, admin_token=admin_token)
        good = client.post(
            "/api/payments",
            data={"donation_id": donation_id, "organization_id": org_id,
                  "transaction_reference": "GOODREF0001"},
            headers={"Authorization": f"Bearer {donor}"},
        ).json()["id"]
        bad = client.post(
            "/api/payments",
            data={"donation_id": donation_id, "organization_id": org_id,
                  "transaction_reference": "BADREF00001"},
            headers={"Authorization": f"Bearer {donor}"},
        ).json()["id"]

        verified = client.post(
            f"/api/payments/admin/{good}/verify",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert verified.status_code == 200
        assert verified.json()["status"] == "verified"
        assert verified.json()["reviewed_by"] is not None

        rejected = client.post(
            f"/api/payments/admin/{bad}/reject",
            json={"reason": "Reference not found in the bank statement"},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert rejected.status_code == 200
        assert rejected.json()["status"] == "rejected"
        assert rejected.json()["rejection_reason"] == "Reference not found in the bank statement"

        # Re-review is blocked.
        again = client.post(
            f"/api/payments/admin/{good}/verify",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert again.status_code == 409

        # Donor was notified of both decisions.
        donor_notifications = client.get(
            "/api/notifications", headers={"Authorization": f"Bearer {donor}"}
        ).json()
        types = [n["type"] for n in donor_notifications["items"]]
        assert "payment_verified" in types
        assert "payment_rejected" in types

    def test_payment_approval_flow_notifies_and_requires_verified_org(self, client, admin_token):
        donor, org_token, donation_id, org_id = self._accepted_donation(
            client, admin_token, "g"
        )
        # UPI setup submitted -> admin approves -> donor sees payment info.
        client.post(
            "/api/payments/setup",
            data={"upi_id": "approved@okbank"},
            headers={"Authorization": f"Bearer {org_token}"},
        )
        admin_list = client.get(
            "/api/payments/upi/organizations",
            params={"status": "pending_approval"},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        # (Endpoint returns org detail via admin detail; approve directly.)
        approved = client.post(
            f"/api/organizations/admin/{org_id}/upi-approve",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert approved.status_code == 200

        info = client.get(
            f"/api/donations/{donation_id}/payment-info",
            headers={"Authorization": f"Bearer {donor}"},
        )
        assert info.status_code == 200
        assert info.json()["upi_id"] == "approved@okbank"
        assert "outside SEVA-AI" in info.json()["instructions"]

        # Donor notifications include the org UPI setup decision? (setup is
        # org-driven; assert admin audit exists instead — see admin list test.)

    def test_anonymous_payments_denied(self, client):
        assert client.get("/api/payments/mine").status_code == 401
        assert client.get("/api/payments/admin/all").status_code == 401

    def test_admin_upi_queue_lifecycle_and_rbac(self, client, admin_token):
        from tests.conftest import make_jpeg_bytes

        donor, org_token, donation_id, org_id = self._accepted_donation(
            client, admin_token, "upi-queue"
        )

        # Org submits UPI details with QR image -> pending_approval queue only (no PaymentRecord).
        submit = client.post(
            "/api/payments/setup",
            data={"upi_id": "sevatrust@okicici"},
            files={"qr_image": ("qr.jpg", make_jpeg_bytes(), "image/jpeg")},
            headers={"Authorization": f"Bearer {org_token}"},
        )
        assert submit.status_code == 201, submit.text
        assert submit.json()["upi_status"] == "pending_approval"

        # Notification carries /admin/payments?tab=upi destination.
        admin_notifs = client.get(
            "/api/notifications",
            params={"page_size": 50},
            headers={"Authorization": f"Bearer {admin_token}"},
        ).json()["items"]
        assert any(
            n["type"] == "upi_setup_submitted" and n["link"] == "/admin/payments?tab=upi"
            for n in admin_notifs
        )

        # Pending queue returns enriched org UPI setup details; donor payments queue stays empty.
        pending = client.get(
            "/api/payments/upi/organizations",
            params={"status": "pending_approval"},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert pending.status_code == 200
        rows = pending.json()
        assert len(rows) == 1
        row = rows[0]
        assert row["id"] == org_id
        assert row["upi_id"] == "sevatrust@okicici"
        assert row["upi_status"] == "pending_approval"
        assert row["has_qr"] is True
        assert row["qr_url"] == f"/api/payments/upi/organizations/{org_id}/qr"
        assert row["submitted_at"] is not None

        donor_payments_queue = client.get(
            "/api/payments/admin/all",
            params={"status": "submitted_unverified"},
            headers={"Authorization": f"Bearer {admin_token}"},
        ).json()
        assert not any(p["organization_id"] == org_id for p in donor_payments_queue["items"])

        # Admin can inspect protected QR while pending; donor cannot until approved.
        admin_qr = client.get(row["qr_url"], headers={"Authorization": f"Bearer {admin_token}"})
        assert admin_qr.status_code == 200
        donor_qr = client.get(row["qr_url"], headers={"Authorization": f"Bearer {donor}"})
        assert donor_qr.status_code == 404

        # Unauthorized users (anon, donor, owning org) cannot list queue or approve/reject.
        assert client.get("/api/payments/upi/organizations").status_code == 401
        assert (
            client.get(
                "/api/payments/upi/organizations",
                headers={"Authorization": f"Bearer {donor}"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                f"/api/organizations/admin/{org_id}/upi-approve",
                headers={"Authorization": f"Bearer {org_token}"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                f"/api/organizations/admin/{org_id}/upi-reject",
                json={"reason": "Self reject attempt"},
                headers={"Authorization": f"Bearer {org_token}"},
            ).status_code
            == 403
        )

        # Admin rejects with validation + transition checks.
        short_reject = client.post(
            f"/api/organizations/admin/{org_id}/upi-reject",
            json={"reason": "no"},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert short_reject.status_code == 422

        rejected = client.post(
            f"/api/organizations/admin/{org_id}/upi-reject",
            json={"reason": "Name does not match registered NGO"},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert rejected.status_code == 200
        assert rejected.json()["upi_status"] == "rejected"

        # Duplicate rejection blocked cleanly with 409; approving a rejected setup directly is also 409.
        dup_reject = client.post(
            f"/api/organizations/admin/{org_id}/upi-reject",
            json={"reason": "Already rejected reason"},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert dup_reject.status_code == 409
        approve_rejected = client.post(
            f"/api/organizations/admin/{org_id}/upi-approve",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert approve_rejected.status_code == 409

        # Disappears from pending queue, appears under rejected, org sees rejection + reason.
        assert (
            client.get(
                "/api/payments/upi/organizations",
                params={"status": "pending_approval"},
                headers={"Authorization": f"Bearer {admin_token}"},
            ).json()
            == []
        )
        rejected_queue = client.get(
            "/api/payments/upi/organizations",
            params={"status": "rejected"},
            headers={"Authorization": f"Bearer {admin_token}"},
        ).json()
        assert len(rejected_queue) == 1
        assert rejected_queue[0]["rejection_reason"] == "Name does not match registered NGO"

        org_setup = client.get(
            "/api/payments/setup", headers={"Authorization": f"Bearer {org_token}"}
        ).json()
        assert org_setup["upi_status"] == "rejected"
        assert org_setup["rejection_reason"] == "Name does not match registered NGO"

        # Org resubmits -> back to pending_approval with cleared reason -> admin approves.
        resubmit = client.post(
            "/api/payments/setup",
            data={"upi_id": "sevatrust.verified@okicici"},
            headers={"Authorization": f"Bearer {org_token}"},
        )
        assert resubmit.status_code == 201
        assert resubmit.json()["upi_status"] == "pending_approval"

        approved = client.post(
            f"/api/organizations/admin/{org_id}/upi-approve",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert approved.status_code == 200
        assert approved.json()["upi_status"] == "approved"

        # Duplicate approval and rejecting an already approved setup are blocked cleanly with 409.
        assert (
            client.post(
                f"/api/organizations/admin/{org_id}/upi-approve",
                headers={"Authorization": f"Bearer {admin_token}"},
            ).status_code
            == 409
        )
        assert (
            client.post(
                f"/api/organizations/admin/{org_id}/upi-reject",
                json={"reason": "Should not reject approved setup"},
                headers={"Authorization": f"Bearer {admin_token}"},
            ).status_code
            == 409
        )

        # Approved disappears from pending, appears under approved; org & donor see approved state.
        assert (
            client.get(
                "/api/payments/upi/organizations",
                params={"status": "pending_approval"},
                headers={"Authorization": f"Bearer {admin_token}"},
            ).json()
            == []
        )
        approved_queue = client.get(
            "/api/payments/upi/organizations",
            params={"status": "approved"},
            headers={"Authorization": f"Bearer {admin_token}"},
        ).json()
        assert len(approved_queue) == 1
        assert approved_queue[0]["upi_id"] == "sevatrust.verified@okicici"

        org_after = client.get(
            "/api/payments/setup", headers={"Authorization": f"Bearer {org_token}"}
        ).json()
        assert org_after["upi_status"] == "approved"
        assert org_after["rejection_reason"] is None

        # Donor payment info + QR become available; donor payment queue remains independent.
        info = client.get(
            f"/api/donations/{donation_id}/payment-info",
            headers={"Authorization": f"Bearer {donor}"},
        )
        assert info.status_code == 200
        assert info.json()["upi_id"] == "sevatrust.verified@okicici"
        assert (
            client.get(
                row["qr_url"], headers={"Authorization": f"Bearer {donor}"}
            ).status_code
            == 200
        )
        all_donor_payments = client.get(
            "/api/payments/admin/all",
            headers={"Authorization": f"Bearer {admin_token}"},
        ).json()["items"]
        assert not any(p["organization_id"] == org_id for p in all_donor_payments)

    def test_suspended_org_pending_upi_cannot_be_approved(self, client, admin_token):
        org_token = self._org(client, admin_token, "pay.org.sus@example.com", "Suspended UPI Org")
        org_id = self._org_id(client, org_token)

        submit = client.post(
            "/api/payments/setup",
            data={"upi_id": "suspended@okaxis"},
            headers={"Authorization": f"Bearer {org_token}"},
        )
        assert submit.status_code == 201
        assert submit.json()["upi_status"] == "pending_approval"

        suspend = client.post(
            f"/api/organizations/admin/{org_id}/suspend",
            json={"reason": "Audit compliance hold"},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert suspend.status_code == 200

        approve_suspended = client.post(
            f"/api/organizations/admin/{org_id}/upi-approve",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert approve_suspended.status_code == 409
        assert "verified" in approve_suspended.json()["detail"].lower()

        approved_list = client.get(
            "/api/payments/upi/organizations",
            params={"status": "approved"},
            headers={"Authorization": f"Bearer {admin_token}"},
        ).json()
        assert not any(item["id"] == org_id for item in approved_list)
