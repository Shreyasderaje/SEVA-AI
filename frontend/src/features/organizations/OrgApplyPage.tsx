/** Organization application form (M3). */

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Building2, FileCheck2, FileUp, MapPin, UserCheck } from "lucide-react";
import { div } from "motion/react-m";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { z } from "zod";

import {
  DASHBOARD_EASE,
  DashboardMotionRoot,
  ErrorBanner,
  PageHeader,
} from "@/components/dashboard/DashboardPrimitives";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Select, Textarea } from "@/components/ui/form-controls";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/features/auth/auth-context";
import { ApiError } from "@/lib/api";
import { applyOrganization } from "@/lib/organization-api";

const m = { div };

const applySchema = z
  .object({
    name: z.string().min(3, "Organization name needs at least 3 characters").max(200),
    org_type: z.enum(["ngo", "ashram", "trust", "other"]),
    description: z.string().max(1000, "Description is too long").optional(),
    address: z.string().min(5, "Give the full address").max(500),
    contact_email: z.string().email("Enter a valid email address"),
    contact_phone: z.string().max(30).optional(),
    representative_name: z.string().min(1, "Representative name is required").max(120),
    use_coordinates: z.boolean().optional(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    location_consent: z.boolean().optional(),
  })
  .refine(
    (data) =>
      !data.use_coordinates ||
      (data.latitude !== undefined && data.longitude !== undefined && data.location_consent),
    {
      message: "Enter both coordinates and tick the consent box to store them",
      path: ["location_consent"],
    },
  );

type ApplyValues = z.infer<typeof applySchema>;

export function OrgApplyPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [document, setDocument] = useState<File | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ApplyValues>({
    resolver: zodResolver(applySchema),
    defaultValues: { org_type: "ngo", use_coordinates: false, location_consent: false },
  });
  const useCoordinates = watch("use_coordinates");

  const onDocumentChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setDocError("Verification documents must be 10 MB or smaller.");
      return;
    }
    setDocError(null);
    setDocument(file);
  };

  const onSubmit = async (values: ApplyValues) => {
    setSubmitError(null);
    if (!document) {
      setDocError("Attach a verification document (PDF, JPEG, or PNG).");
      return;
    }
    try {
      await applyOrganization({
        name: values.name,
        org_type: values.org_type,
        description: values.description,
        address: values.address,
        contact_email: values.contact_email,
        contact_phone: values.contact_phone,
        representative_name: values.representative_name,
        latitude: values.use_coordinates ? values.latitude : undefined,
        longitude: values.use_coordinates ? values.longitude : undefined,
        location_consent: values.use_coordinates ? Boolean(values.location_consent) : false,
        document,
      });
      toast.success("Application submitted — an admin will review it.");
      navigate("/organization");
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : "Could not submit the application.";
      setError("root", { message });
      setSubmitError(message);
    }
  };

  return (
    <DashboardMotionRoot>
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <PageHeader
          eyebrow="Organization onboarding"
          title="Organization application"
          description={`${user?.full_name ? `${user.full_name}, submit` : "Submit"} your organization for admin verification. Verified organizations can publish needs and receive donation matches.`}
          actions={
            <Button
              asChild
              variant="outline"
              size="sm"
              className="border-[#0B4035]/20 bg-white text-[#071E1A] hover:bg-[#0B4035]/5"
            >
              <Link to="/organization">
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Organization overview
              </Link>
            </Button>
          }
        />

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-6">
          {submitError && <ErrorBanner message={submitError} />}

          <m.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: DASHBOARD_EASE }}
          >
            <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
              <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
                <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#071E1A]">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#071E1A] text-xs font-bold text-[#B9E4D5]">
                    01
                  </span>
                  <Building2 className="h-4 w-4 text-[#16A085]" aria-hidden />
                  Organization details
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 pt-5">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="name" className="text-[#071E1A]">Organization name</Label>
                  <Input
                    id="name"
                    aria-invalid={Boolean(errors.name)}
                    className="border-[#0B4035]/20 bg-white"
                    {...register("name")}
                  />
                  {errors.name && (
                    <p className="text-sm font-medium text-destructive">{errors.name.message}</p>
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="org_type" className="text-[#071E1A]">Type</Label>
                  <Select
                    id="org_type"
                    className="border-[#0B4035]/20 bg-white"
                    {...register("org_type")}
                  >
                    <option value="ngo">NGO</option>
                    <option value="ashram">Ashram</option>
                    <option value="trust">Charitable trust</option>
                    <option value="other">Other</option>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="description" className="text-[#071E1A]">
                    What do you do? (optional)
                  </Label>
                  <Textarea
                    id="description"
                    className="border-[#0B4035]/20 bg-white"
                    {...register("description")}
                  />
                  {errors.description && (
                    <p className="text-sm font-medium text-destructive">
                      {errors.description.message}
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="address" className="text-[#071E1A]">Address</Label>
                  <Input
                    id="address"
                    aria-invalid={Boolean(errors.address)}
                    className="border-[#0B4035]/20 bg-white"
                    {...register("address")}
                  />
                  {errors.address && (
                    <p className="text-sm font-medium text-destructive">
                      {errors.address.message}
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </m.div>

          <m.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.05, ease: DASHBOARD_EASE }}
          >
            <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
              <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
                <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#071E1A]">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#071E1A] text-xs font-bold text-[#B9E4D5]">
                    02
                  </span>
                  <UserCheck className="h-4 w-4 text-[#16A085]" aria-hidden />
                  Contact
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 pt-5">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="contact_email" className="text-[#071E1A]">
                    Contact email
                  </Label>
                  <Input
                    id="contact_email"
                    type="email"
                    aria-invalid={Boolean(errors.contact_email)}
                    className="border-[#0B4035]/20 bg-white"
                    {...register("contact_email")}
                  />
                  {errors.contact_email && (
                    <p className="text-sm font-medium text-destructive">
                      {errors.contact_email.message}
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="contact_phone" className="text-[#071E1A]">
                      Phone (optional)
                    </Label>
                    <Input
                      id="contact_phone"
                      className="border-[#0B4035]/20 bg-white"
                      {...register("contact_phone")}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="representative_name" className="text-[#071E1A]">
                      Representative
                    </Label>
                    <Input
                      id="representative_name"
                      aria-invalid={Boolean(errors.representative_name)}
                      className="border-[#0B4035]/20 bg-white"
                      {...register("representative_name")}
                    />
                    {errors.representative_name && (
                      <p className="text-sm font-medium text-destructive">
                        {errors.representative_name.message}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </m.div>

          <m.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.1, ease: DASHBOARD_EASE }}
          >
            <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
              <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
                <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#071E1A]">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#071E1A] text-xs font-bold text-[#B9E4D5]">
                    03
                  </span>
                  <FileCheck2 className="h-4 w-4 text-[#16A085]" aria-hidden />
                  Verification document
                </CardTitle>
                <CardDescription className="text-[#0B4035]/75">
                  Registration certificate, trust deed, or similar. PDF, JPEG, or PNG —
                  maximum 10 MB. Only you and admins can open it.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 pt-5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,image/jpeg,image/png"
                  className="hidden"
                  onChange={onDocumentChange}
                />
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                    className="border-[#0B4035]/25 bg-white text-[#071E1A] hover:bg-[#0B4035]/5"
                  >
                    <FileUp aria-hidden /> {document ? document.name : "Choose document"}
                  </Button>
                  {document && (
                    <span className="rounded-full bg-[#16A085]/12 px-3 py-1 text-xs font-medium text-[#0B4035]">
                      {(document.size / 1024).toFixed(0)} KB ready
                    </span>
                  )}
                </div>
                {docError && <p className="text-sm font-medium text-destructive">{docError}</p>}
              </CardContent>
            </Card>
          </m.div>

          <m.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.14, ease: DASHBOARD_EASE }}
          >
            <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
              <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
                <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#071E1A]">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#071E1A] text-xs font-bold text-[#B9E4D5]">
                    04
                  </span>
                  <MapPin className="h-4 w-4 text-[#16A085]" aria-hidden />
                  Location (optional)
                </CardTitle>
                <CardDescription className="text-[#0B4035]/75">
                  The address above is enough. Exact coordinates help donation matching
                  and are stored only with your consent.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 pt-5">
                <label className="flex items-center gap-2.5 text-sm font-medium text-[#071E1A]">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#0B4035]"
                    {...register("use_coordinates")}
                  />
                  I want to provide exact map coordinates
                </label>
                {useCoordinates && (
                  <div className="flex flex-col gap-3 rounded-xl border border-[#0B4035]/15 bg-[#F5F0E5]/55 p-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="latitude" className="text-[#071E1A]">Latitude</Label>
                        <Input
                          id="latitude"
                          type="number"
                          step="any"
                          aria-invalid={Boolean(errors.latitude)}
                          className="border-[#0B4035]/20 bg-white"
                          {...register("latitude")}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="longitude" className="text-[#071E1A]">Longitude</Label>
                        <Input
                          id="longitude"
                          type="number"
                          step="any"
                          aria-invalid={Boolean(errors.longitude)}
                          className="border-[#0B4035]/20 bg-white"
                          {...register("longitude")}
                        />
                      </div>
                    </div>
                    {(errors.latitude || errors.longitude) && (
                      <p className="text-sm font-medium text-destructive">
                        {errors.latitude?.message ?? errors.longitude?.message}
                      </p>
                    )}
                    <label className="flex items-center gap-2.5 text-sm text-[#071E1A]">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[#0B4035]"
                        aria-invalid={Boolean(errors.location_consent)}
                        {...register("location_consent")}
                      />
                      I consent to SEVA-AI storing these coordinates for donation matching.
                    </label>
                    {errors.location_consent && (
                      <p className="text-sm font-medium text-destructive">
                        {errors.location_consent.message}
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </m.div>

          <div className="flex justify-end rounded-2xl border border-[#0B4035]/12 bg-white px-5 py-4 shadow-sm">
            <Button
              type="submit"
              size="lg"
              disabled={isSubmitting}
              className="bg-[#071E1A] text-white hover:bg-[#0B4035]"
            >
              {isSubmitting ? "Submitting…" : "Submit application"}
            </Button>
          </div>
        </form>
      </div>
    </DashboardMotionRoot>
  );
}
