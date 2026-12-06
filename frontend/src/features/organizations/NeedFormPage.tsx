/** Create / edit an organization need (M3). */

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, CalendarClock, Layers, PackageCheck } from "lucide-react";
import { div } from "motion/react-m";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { z } from "zod";

import {
  DASHBOARD_EASE,
  DashboardMotionRoot,
  ErrorBanner,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
} from "@/components/dashboard/DashboardPrimitives";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, Textarea } from "@/components/ui/form-controls";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { listCategories } from "@/lib/donation-api";
import { createNeed, getNeed, updateNeed } from "@/lib/organization-api";
import type { DonationCategory } from "@/types/donations";
import { URGENCIES, type Need } from "@/types/needs";

const m = { div };

const needSchema = z.object({
  category_code: z.enum(
    ["clothing", "grains_rice", "packaged_food", "utensils", "other"],
    { message: "Choose a category" },
  ),
  subcategory_id: z.string().optional(),
  title: z.string().min(3, "Title needs at least 3 characters").max(150),
  description: z.string().max(2000, "Description is too long").optional(),
  unit: z.enum(["kg", "pieces", "packets", "sets", "litres"]),
  quantity_required: z.coerce.number().positive("Required quantity must be greater than zero"),
  urgency: z.enum(["low", "medium", "high", "critical"]),
  required_by: z.string().optional(),
  notes: z.string().max(1000).optional(),
});

type NeedFormValues = z.infer<typeof needSchema>;

export function NeedFormPage({ mode }: { mode: "create" | "edit" }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [categories, setCategories] = useState<DonationCategory[]>([]);
  const [existingNeed, setExistingNeed] = useState<Need | null>(null);
  const [loading, setLoading] = useState(mode === "edit");
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<NeedFormValues>({
    resolver: zodResolver(needSchema),
    defaultValues: { unit: "pieces", urgency: "medium" },
  });
  const categoryCode = watch("category_code");
  const selectedCategory = categories.find((c) => c.code === categoryCode);

  useEffect(() => {
    listCategories().then(setCategories).catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    if (mode !== "edit" || !id) return;
    getNeed(id)
      .then((need) => {
        setExistingNeed(need);
        reset({
          category_code: (need.category_code ?? "other") as NeedFormValues["category_code"],
          subcategory_id: need.subcategory_id ?? "",
          title: need.title,
          description: need.description ?? "",
          unit: need.unit as NeedFormValues["unit"],
          quantity_required: need.quantity_required,
          urgency: need.urgency,
          required_by: need.required_by ?? "",
          notes: need.notes ?? "",
        });
        setLoading(false);
      })
      .catch(() => {
        setLoading(false);
        toast.error("Could not load this need.");
      });
  }, [mode, id, reset]);

  const onSubmit = async (values: NeedFormValues) => {
    setSubmitError(null);
    const category = categories.find((c) => c.code === values.category_code);
    if (!category) {
      setSubmitError("Choose a category.");
      return;
    }
    const payload = {
      category_id: category.id,
      subcategory_id: values.subcategory_id || undefined,
      title: values.title,
      description: values.description || undefined,
      unit: values.unit,
      quantity_required: values.quantity_required,
      urgency: values.urgency,
      required_by: values.required_by || undefined,
      notes: values.notes || undefined,
    };
    try {
      if (mode === "create") {
        await createNeed(payload);
        toast.success("Need published");
      } else if (id) {
        await updateNeed(id, payload);
        toast.success("Need updated");
      }
      navigate("/organization");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Could not save the need.";
      setSubmitError(message);
    }
  };

  if (loading) {
    return (
      <DashboardMotionRoot>
        <div className="mx-auto max-w-3xl">
          <LoadingSkeleton rows={3} />
        </div>
      </DashboardMotionRoot>
    );
  }

  const fulfilPct =
    existingNeed && existingNeed.quantity_required > 0
      ? Math.min(
          100,
          Math.round((existingNeed.quantity_fulfilled / existingNeed.quantity_required) * 100),
        )
      : 0;

  return (
    <DashboardMotionRoot>
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <PageHeader
          eyebrow={mode === "create" ? "Publish need" : "Update need"}
          title={mode === "create" ? "Create a need" : "Edit need"}
          description="Active needs of your verified organization appear in donation matching."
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

        {existingNeed && (
          <Card className="border-[#16A085]/25 bg-white shadow-sm">
            <CardContent className="flex flex-col gap-2.5 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-semibold text-[#071E1A]">
                  <PackageCheck className="h-4 w-4 text-[#16A085]" aria-hidden />
                  Current fulfilment progress
                </span>
                <div className="flex items-center gap-2">
                  <StatusBadge status={existingNeed.urgency} className="text-[10px]" />
                  <StatusBadge status={existingNeed.status} className="text-[10px]" />
                </div>
              </div>
              <p className="text-xs text-[#0B4035]/80">
                {existingNeed.quantity_fulfilled}/{existingNeed.quantity_required}{" "}
                {existingNeed.unit} fulfilled · {existingNeed.remaining_quantity} remaining
              </p>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#0B4035]/10">
                <m.div
                  initial={{ width: 0 }}
                  animate={{ width: `${fulfilPct}%` }}
                  transition={{ duration: 0.4, ease: DASHBOARD_EASE }}
                  className="h-full rounded-full bg-[#16A085]"
                />
              </div>
            </CardContent>
          </Card>
        )}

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
                  <Layers className="h-4 w-4 text-[#16A085]" aria-hidden />
                  Category & description
                </CardTitle>
                <CardDescription className="text-[#0B4035]/75">
                  Choose the matching category so incoming donations align with your drive.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 pt-5">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="title" className="text-[#071E1A]">Title</Label>
                  <Input
                    id="title"
                    aria-invalid={Boolean(errors.title)}
                    className="border-[#0B4035]/20 bg-white"
                    {...register("title")}
                  />
                  {errors.title && (
                    <p className="text-sm font-medium text-destructive">{errors.title.message}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="category_code" className="text-[#071E1A]">Category</Label>
                    <Select
                      id="category_code"
                      aria-invalid={Boolean(errors.category_code)}
                      className="border-[#0B4035]/20 bg-white"
                      {...register("category_code")}
                    >
                      <option value="">Choose…</option>
                      {categories.map((category) => (
                        <option key={category.id} value={category.code}>
                          {category.display_name}
                        </option>
                      ))}
                    </Select>
                    {errors.category_code && (
                      <p className="text-sm font-medium text-destructive">
                        {errors.category_code.message}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="subcategory_id" className="text-[#071E1A]">
                      Subcategory (optional)
                    </Label>
                    <Select
                      id="subcategory_id"
                      className="border-[#0B4035]/20 bg-white"
                      {...register("subcategory_id")}
                    >
                      <option value="">None</option>
                      {(selectedCategory?.subcategories ?? []).map((subcategory) => (
                        <option key={subcategory.id} value={subcategory.id}>
                          {subcategory.display_name}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="description" className="text-[#071E1A]">
                    Description (optional)
                  </Label>
                  <Textarea
                    id="description"
                    className="border-[#0B4035]/20 bg-white"
                    {...register("description")}
                  />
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
                  <CalendarClock className="h-4 w-4 text-[#16A085]" aria-hidden />
                  Quantity, urgency & schedule
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 pt-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="quantity_required" className="text-[#071E1A]">
                      Required quantity
                    </Label>
                    <Input
                      id="quantity_required"
                      type="number"
                      step="any"
                      min="0"
                      aria-invalid={Boolean(errors.quantity_required)}
                      className="border-[#0B4035]/20 bg-white"
                      {...register("quantity_required")}
                    />
                    {errors.quantity_required && (
                      <p className="text-sm font-medium text-destructive">
                        {errors.quantity_required.message}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="unit" className="text-[#071E1A]">Unit</Label>
                    <Select
                      id="unit"
                      className="border-[#0B4035]/20 bg-white"
                      {...register("unit")}
                    >
                      <option value="kg">kg</option>
                      <option value="pieces">pieces</option>
                      <option value="packets">packets</option>
                      <option value="sets">sets</option>
                      <option value="litres">litres</option>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="urgency" className="text-[#071E1A]">Urgency</Label>
                    <Select
                      id="urgency"
                      className="border-[#0B4035]/20 bg-white"
                      {...register("urgency")}
                    >
                      {URGENCIES.map((urgency) => (
                        <option key={urgency} value={urgency}>{urgency}</option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="required_by" className="text-[#071E1A]">
                    Required by (optional)
                  </Label>
                  <Input
                    id="required_by"
                    type="date"
                    className="border-[#0B4035]/20 bg-white"
                    {...register("required_by")}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="notes" className="text-[#071E1A]">Notes (optional)</Label>
                  <Textarea
                    id="notes"
                    className="border-[#0B4035]/20 bg-white"
                    {...register("notes")}
                  />
                </div>
              </CardContent>
            </Card>
          </m.div>

          <div className="flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-[#0B4035]/12 bg-white px-5 py-4 shadow-sm">
            <Button
              type="submit"
              size="lg"
              disabled={isSubmitting}
              className="bg-[#071E1A] text-white hover:bg-[#0B4035]"
            >
              {isSubmitting ? "Saving…" : mode === "create" ? "Publish need" : "Save changes"}
            </Button>
          </div>
        </form>
      </div>
    </DashboardMotionRoot>
  );
}
