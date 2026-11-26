import { NextResponse } from "next/server";

import { Contact as ContactModel } from "@/models/Contact";
import { Complaint as ComplaintModel } from "@/models/Complaint";
import { Donation as DonationModel } from "@/models/Donation";
import { JoinApplication as JoinApplicationModel } from "@/models/JoinApplication";

import { connectToDatabase } from "@/utils/db";
import { getAdminSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getAdminSession();

    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized" },
        {
          status: 401,
          headers: {
            "Cache-Control": "private, no-store, max-age=0",
          },
        }
      );
    }

    await connectToDatabase();

    const [
      contactsTotal,
      complaintsTotal,
      donationStats,
      volunteerCount,
      internshipCount,
    ] = await Promise.all([
      ContactModel.countDocuments(),
      ComplaintModel.countDocuments(),

      DonationModel.aggregate([
        {
          $group: {
            _id: null,
            totalCount: { $sum: 1 },
            totalAmount: { $sum: "$amount" },
            pending: {
              $sum: {
                $cond: [
                  { $eq: ["$status", "Pending Verification"] },
                  1,
                  0,
                ],
              },
            },
            verified: {
              $sum: {
                $cond: [{ $eq: ["$status", "Verified"] }, 1, 0],
              },
            },
            rejected: {
              $sum: {
                $cond: [{ $eq: ["$status", "Rejected"] }, 1, 0],
              },
            },
          },
        },
      ]),

      JoinApplicationModel.countDocuments({ joinType: "Volunteer" }),
      JoinApplicationModel.countDocuments({ joinType: "Internship" }),
    ]);

    const donationSummary = donationStats[0] || {
      totalCount: 0,
      totalAmount: 0,
      pending: 0,
      verified: 0,
      rejected: 0,
    };

    return NextResponse.json(
      {
        contacts: contactsTotal,
        complaints: complaintsTotal,
        donations: donationSummary.totalCount,
        volunteers: volunteerCount,
        internships: internshipCount,
        donationAmount: donationSummary.totalAmount,
        pendingDonations: donationSummary.pending,
        verifiedDonations: donationSummary.verified,
        rejectedDonations: donationSummary.rejected,
      },
      {
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
          Pragma: "no-cache",
        },
      }
    );
  } catch (error) {
    console.error("Admin stats fetch error:", error);

    return NextResponse.json(
      { error: "Failed to fetch stats" },
      {
        status: 500,
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
        },
      }
    );
  }
}
