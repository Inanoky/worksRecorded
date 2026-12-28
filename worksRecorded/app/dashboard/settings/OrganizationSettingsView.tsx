"use client";

import { MaterialConfigurationTemplatesSettings } from "@/components/settings/MaterialConfigurationTemplatesSettings";
import { MembersTable } from "@/components/settings/MembersTable";
import { OrganizationLanguageSwitcher } from "@/components/settings/OrganizationLanguageSwitcher";
import { WhatsappReminderLogsTable } from "@/components/settings/WhatsappReminderLogsTable";
import { WorkersSettingsTable } from "@/components/settings/WorkersSettingsTable";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { SbStommeOrganizationTeam } from "@/flows/sbstomme-construction/SbStommeOrganizationTeam";
import { TgemNotificationSettings } from "@/flows/tgem-invoice-approval/frontend/TgemNotificationSettings";
import type { OrganizationSettingsData } from "./load-settings";

export function OrganizationSettingsView({
	data,
}: {
	data: OrganizationSettingsData;
}) {
	const {
		userId,
		orgId,
		flowUi,
		isTgemOrganization,
		hideOrganizationMaterialSettings,
		hideMemberReminderSettings,
		userData,
		workersData,
		reminderLogs,
		materialConfigurationTemplates,
		materialConfigurationTemplateOptions,
		currentLanguage,
		tgemNotificationSettings,
	} = data;
	return (
		<>
			<OrganizationLanguageSwitcher currentLanguage={currentLanguage} />
			{tgemNotificationSettings?.canManage ? (
				<TgemNotificationSettings
					key={`${orgId}-${tgemNotificationSettings.revision}-${tgemNotificationSettings.canManage}-${tgemNotificationSettings.availableRecipients.map((recipient) => recipient.userId).join(",")}`}
					initial={tgemNotificationSettings}
					language={currentLanguage}
				/>
			) : null}
			{!hideOrganizationMaterialSettings ? (
				<MaterialConfigurationTemplatesSettings
					orgId={orgId || ""}
					templates={materialConfigurationTemplates}
					materialMeasures={
						materialConfigurationTemplateOptions.materialMeasures
					}
					materialTypes={materialConfigurationTemplateOptions.materialTypes}
					organizationLanguage={currentLanguage}
				/>
			) : null}
			{orgId === SB_STOMME_ORGANIZATION_ID && workersData ? (
				<SbStommeOrganizationTeam
					users={userData}
					workers={workersData.workers}
					userId={userId}
					language={currentLanguage}
					hideReminders={hideMemberReminderSettings}
				/>
			) : (
				<>
					<MembersTable
						pageSize={5}
						data={userData}
						exportFileName="Members"
						userid={userId}
						orgId={orgId}
						organizationLanguage={currentLanguage}
						hideReminders={hideMemberReminderSettings}
						hidePhone={Boolean(flowUi.hideMemberPhoneSettings)}
						hideRole={
							isTgemOrganization || Boolean(flowUi.hideMemberRoleSettings)
						}
						hideStatus={isTgemOrganization}
						titleVariant={
							isTgemOrganization
								? "team"
								: (flowUi.settingsTitleVariant ?? "default")
						}
					/>
					{workersData ? (
						<WorkersSettingsTable
							orgId={orgId || ""}
							workers={workersData.workers}
							projects={workersData.projects}
							organizationLanguage={currentLanguage}
							hideReminders={hideMemberReminderSettings}
							showWhatsappLanguage={Boolean(flowUi.showWorkerWhatsappLanguage)}
							hideProjectAssignment={Boolean(
								flowUi.hideWorkerProjectAssignment,
							)}
						/>
					) : null}
				</>
			)}
			{reminderLogs ? (
				<WhatsappReminderLogsTable
					key={orgId}
					orgId={orgId}
					initialPage={reminderLogs}
					organizationLanguage={currentLanguage}
				/>
			) : null}
		</>
	);
}
