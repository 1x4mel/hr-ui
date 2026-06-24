<template>
  <div class="flex flex-col min-h-full">
    <PageHeader
      icon="🏖️"
      title="Nghỉ phép"
      subtitle="Số dư phép & đơn nghỉ của bạn"
    />

    <!-- Manager inbox: approve/reject Open Leave Applications + cancellation requests.
         Shown for HR Manager / Admin even when the account has no Employee record. -->
    <div
      v-if="showManagerPanel"
      class="mt-4 flex-1 max-w-3xl mx-auto w-full space-y-4"
    >
      <!-- HR leave-approval queue (session 42): Open Leave Applications,
           blackout-flagged ones surfaced first. -->
      <div class="bg-app-surface border border-app-border rounded-2xl p-3">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <h2 class="text-sm font-semibold text-app-text-primary">
            Đơn nghỉ chờ duyệt
            <span class="ml-1 text-[11px] text-app-text-muted">
              ({{ pendingApprovals.length }}{{ blackoutCount ? ` · ⛔ ${blackoutCount}` : '' }})
            </span>
          </h2>
          <div class="flex items-center gap-2">
            <label class="inline-flex items-center gap-1 text-[11px] text-app-text-secondary cursor-pointer select-none">
              <input
                v-model="blackoutOnly"
                type="checkbox"
                class="accent-indigo-600"
                @change="onFilterChange"
              >
              Chỉ đơn cấm nghỉ
            </label>
            <AppButton
              variant="ghost"
              size="sm"
              :disabled="loadingPendingApprovals"
              @click="refreshApprovals"
            >
              <span class="mr-1">🔄</span>{{ loadingPendingApprovals ? 'Đang tải…' : 'Làm mới' }}
            </AppButton>
          </div>
        </div>

        <!-- Inbox filters: narrow by team / person (session 43). -->
        <div class="mt-2 flex items-center gap-2 flex-wrap text-[11px]">
          <select
            class="hr-input max-w-[10rem]"
            :value="filterDepartment"
            :disabled="loadingApprovalOptions"
            aria-label="Lọc theo phòng ban"
            @change="onSelectDepartment($event)"
          >
            <option value="">
              Mọi phòng ban
            </option>
            <option
              v-for="d in departmentOptions"
              :key="d.value"
              :value="d.value"
            >
              {{ d.label }}
            </option>
          </select>
          <select
            class="hr-input max-w-[12rem]"
            :value="filterEmployee"
            :disabled="loadingApprovalOptions"
            aria-label="Lọc theo nhân viên"
            @change="onSelectEmployee($event)"
          >
            <option value="">
              Mọi nhân viên
            </option>
            <option
              v-for="e in employeeOptions"
              :key="e.value"
              :value="e.value"
            >
              {{ e.label }}
            </option>
          </select>
          <AppButton
            v-if="filterDepartment || filterEmployee || blackoutOnly"
            variant="ghost"
            size="sm"
            @click="clearFilters"
          >
            Xóa lọc
          </AppButton>
        </div>

        <!-- Bulk-triage bar: select-all + approve/reject many at once. -->
        <div
          v-if="pendingApprovals.length"
          class="mt-2 flex items-center gap-2 flex-wrap rounded-xl border border-app-border bg-app-bg/40 px-3 py-2"
        >
          <label class="inline-flex items-center gap-1.5 text-[11px] text-app-text-secondary cursor-pointer select-none">
            <input
              type="checkbox"
              class="accent-indigo-600"
              :checked="allSelected"
              :indeterminate.prop="someSelected"
              @change="toggleAll"
            >
            {{ selectedNames.length ? `Đã chọn ${selectedNames.length}` : 'Chọn tất cả' }}
          </label>
          <div class="flex-1" />
          <AppButton
            variant="primary"
            size="sm"
            :disabled="!selectedNames.length || bulkBusy"
            @click="onBulkApprove"
          >
            {{ bulkApproving ? '…' : `Duyệt hàng loạt${selectedNames.length ? ` (${selectedNames.length})` : ''}` }}
          </AppButton>
          <AppButton
            variant="ghost"
            size="sm"
            :disabled="!selectedNames.length || bulkBusy"
            @click="onBulkReject"
          >
            {{ bulkRejecting ? '…' : `Từ chối hàng loạt${selectedNames.length ? ` (${selectedNames.length})` : ''}` }}
          </AppButton>
        </div>

        <p
          v-if="pendingApprovalsError && !pendingApprovals.length"
          class="mt-2 text-xs text-amber-500 text-center px-4 py-2"
        >
          {{ pendingApprovalsError }}
        </p>

        <div
          v-else-if="loadingPendingApprovals && !pendingApprovals.length"
          class="flex justify-center py-6"
        >
          <LoadingSpinner />
        </div>

        <EmptyState
          v-else-if="!pendingApprovals.length"
          icon="📭"
          text="Không có đơn nghỉ chờ duyệt"
          :subtext="blackoutOnly ? 'Không có đơn chồng kỳ cấm nghỉ đang chờ.' : 'Khi nhân viên xin nghỉ, đơn sẽ hiện tại đây để duyệt.'"
        />

        <ul
          v-else
          class="mt-2 space-y-2"
        >
          <li
            v-for="app in pendingApprovals"
            :key="app.name"
            class="border border-app-border rounded-xl px-3 py-2.5"
            :class="app.vn_requires_blackout_approval ? 'bg-violet-50/60 dark:bg-violet-900/15 border-violet-200 dark:border-violet-800' : 'bg-app-bg/40'"
          >
            <div class="flex items-start gap-3">
              <input
                v-if="!decided(app)"
                type="checkbox"
                class="mt-1.5 shrink-0 accent-indigo-600"
                :checked="selected.has(app.name)"
                :disabled="bulkBusy"
                aria-label="Chọn đơn nghỉ"
                @change="toggleRow(app)"
              >
              <div class="w-9 h-9 shrink-0 rounded-full bg-indigo-600/15 text-indigo-600 flex items-center justify-center text-xs font-bold">
                {{ initialsOf(app) }}
              </div>
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-semibold text-app-text-primary text-sm truncate">
                    {{ app.employee_name || app.employee || '—' }}
                  </span>
                  <span class="text-[11px] text-app-text-muted truncate">{{ app.leave_type || 'Nghỉ phép' }}</span>
                  <span
                    v-if="app.department"
                    class="px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-indigo-600/10 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300"
                    :title="`Phòng ban: ${app.department}`"
                  >
                    🏢 {{ app.department }}
                  </span>
                  <span
                    v-if="app.vn_requires_blackout_approval"
                    class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300"
                    :title="app.vn_blackout_decision ? `Kỳ cấm nghỉ: ${app.vn_blackout_decision}` : 'Đơn chồng kỳ cấm nghỉ'"
                  >
                    ⛔ {{ app.vn_blackout_decision || 'Cần duyệt HR' }}
                  </span>
                </div>
                <p class="mt-1 text-xs text-app-text-secondary">
                  {{ dateRangeLabel(app) }}
                  <span
                    v-if="(app.total_leave_days ?? 0) > 0"
                    class="text-app-text-muted"
                  >
                    · {{ formatQty(app.total_leave_days) }} ngày
                  </span>
                  <span
                    v-if="app.posting_date"
                    class="text-app-text-muted"
                  > · gửi {{ app.posting_date }}</span>
                </p>
                <p
                  v-if="app.description"
                  class="mt-1 text-[11px] text-app-text-muted line-clamp-2"
                >
                  “{{ app.description }}”
                </p>
              </div>
              <!-- Actions -->
              <div class="shrink-0 flex flex-col gap-1.5">
                <AppButton
                  variant="primary"
                  size="sm"
                  :disabled="approvingLeave === app.name || rejectingLeave === app.name || decided(app)"
                  @click="onApproveLeave(app)"
                >
                  {{ approvingLeave === app.name ? '…' : 'Duyệt' }}
                </AppButton>
                <AppButton
                  variant="ghost"
                  size="sm"
                  :disabled="approvingLeave === app.name || rejectingLeave === app.name || decided(app)"
                  @click="onRejectLeave(app)"
                >
                  {{ rejectingLeave === app.name ? '…' : 'Từ chối' }}
                </AppButton>
              </div>
            </div>
          </li>
        </ul>
      </div>

      <!-- Cancellation-request inbox. -->
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-sm font-semibold text-app-text-primary">
          Duyệt yêu cầu hủy
          <span class="ml-1 text-[11px] text-app-text-muted">
            ({{ pendingCancellations.length }}/{{ allCancellations.length }})
          </span>
        </h2>
        <AppButton
          variant="ghost"
          size="sm"
          :disabled="loadingAllCancellations"
          @click="refreshInbox"
        >
          <span class="mr-1">🔄</span>{{ loadingAllCancellations ? 'Đang tải…' : 'Làm mới' }}
        </AppButton>
      </div>

      <!-- Inbox filters: narrow by team / person (mirror the approval queue). -->
      <div class="mt-2 flex items-center gap-2 flex-wrap text-[11px]">
        <select
          class="hr-input max-w-[10rem]"
          :value="cancelFilterDepartment"
          :disabled="loadingCancellationOptions"
          aria-label="Lọc yêu cầu hủy theo phòng ban"
          @change="onSelectCancelDepartment($event)"
        >
          <option value="">
            Mọi phòng ban
          </option>
          <option
            v-for="d in cancelDepartmentOptions"
            :key="d.value"
            :value="d.value"
          >
            {{ d.label }}
          </option>
        </select>
        <select
          class="hr-input max-w-[12rem]"
          :value="cancelFilterEmployee"
          :disabled="loadingCancellationOptions"
          aria-label="Lọc yêu cầu hủy theo nhân viên"
          @change="onSelectCancelEmployee($event)"
        >
          <option value="">
            Mọi nhân viên
          </option>
          <option
            v-for="e in cancelEmployeeOptions"
            :key="e.value"
            :value="e.value"
          >
            {{ e.label }}
          </option>
        </select>
        <AppButton
          v-if="cancelFilterDepartment || cancelFilterEmployee"
          variant="ghost"
          size="sm"
          @click="clearCancelFilters"
        >
          Xóa lọc
        </AppButton>
      </div>

      <!-- Bulk-triage bar: select-all + approve/reject many cancellation requests at once. -->
      <div
        v-if="pendingCancellations.length"
        class="flex items-center gap-2 flex-wrap rounded-xl border border-app-border bg-app-bg/40 px-3 py-2"
      >
        <label class="inline-flex items-center gap-1.5 text-[11px] text-app-text-secondary cursor-pointer select-none">
          <input
            type="checkbox"
            class="accent-indigo-600"
            :checked="allCancelSelected"
            :indeterminate.prop="someCancelSelected"
            @change="toggleAllCancel"
          >
          {{ selectedCancelNames.length ? `Đã chọn ${selectedCancelNames.length}` : 'Chọn tất cả' }}
        </label>
        <div class="flex-1" />
        <AppButton
          variant="primary"
          size="sm"
          :disabled="!selectedCancelNames.length || bulkCancelBusy"
          @click="onBulkApproveCancel"
        >
          {{ bulkApprovingCancellations ? '…' : `Duyệt hủy hàng loạt${selectedCancelNames.length ? ` (${selectedCancelNames.length})` : ''}` }}
        </AppButton>
        <AppButton
          variant="ghost"
          size="sm"
          :disabled="!selectedCancelNames.length || bulkCancelBusy"
          @click="onBulkRejectCancel"
        >
          {{ bulkRejectingCancellations ? '…' : `Từ chối hàng loạt${selectedCancelNames.length ? ` (${selectedCancelNames.length})` : ''}` }}
        </AppButton>
      </div>

      <p
        v-if="allCancellationError && !allCancellations.length"
        class="text-xs text-amber-500 text-center px-4 py-2"
      >
        {{ allCancellationError }}
      </p>

      <EmptyState
        v-else-if="!allCancellations.length"
        icon="📭"
        text="Không có yêu cầu hủy phép"
        subtext="Khi nhân viên xin hủy đơn đã duyệt, danh sách sẽ hiện tại đây."
      />

      <ul
        v-else
        class="space-y-2"
      >
        <li
          v-for="c in allCancellations"
          :key="c.name"
          class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
        >
          <div class="flex items-start gap-3">
            <input
              v-if="isCancellablePending(c)"
              type="checkbox"
              class="mt-1.5 shrink-0 accent-indigo-600"
              :checked="selectedCancel.has(c.name)"
              :disabled="bulkCancelBusy"
              aria-label="Chọn yêu cầu hủy"
              @change="toggleCancelRow(c)"
            >
            <div class="w-9 h-9 shrink-0 rounded-full bg-indigo-600/15 text-indigo-600 flex items-center justify-center text-xs font-bold">
              {{ initialsOf(c) }}
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-semibold text-app-text-primary text-sm truncate">
                  {{ c.employee_name || c.employee || '—' }}
                </span>
                <span
                  v-if="c.department"
                  class="px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-indigo-600/10 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300"
                  :title="`Phòng ban: ${c.department}`"
                >
                  🏢 {{ c.department }}
                </span>
                <StatusBadge
                  v-if="cancelStatus(c)"
                  :status="cancelStatus(c)"
                />
              </div>
              <p class="mt-1 text-xs text-app-text-secondary">
                <span class="text-app-text-muted">Đơn:</span>
                {{ c.leave_application || '—' }}
                <span
                  v-if="c.work_date"
                  class="text-app-text-muted"
                > · {{ c.work_date }}</span>
              </p>
              <p
                v-if="c.reason"
                class="mt-1 text-[11px] text-app-text-muted line-clamp-2"
              >
                “{{ c.reason }}”
              </p>
              <p
                v-if="c.rejection_reason"
                class="mt-1 text-[11px] text-red-500 line-clamp-2"
              >
                Từ chối: {{ c.rejection_reason }}
              </p>
            </div>
            <!-- Actions -->
            <div
              v-if="isCancellablePending(c)"
              class="shrink-0 flex flex-col gap-1.5"
            >
              <AppButton
                variant="primary"
                size="sm"
                :disabled="approvingId === c.name || rejectingId === c.name"
                @click="onApprove(c)"
              >
                {{ approvingId === c.name ? '…' : 'Duyệt hủy' }}
              </AppButton>
              <AppButton
                variant="ghost"
                size="sm"
                :disabled="approvingId === c.name || rejectingId === c.name"
                @click="onReject(c)"
              >
                {{ rejectingId === c.name ? '…' : 'Từ chối' }}
              </AppButton>
            </div>
          </div>
        </li>
      </ul>
    </div>

    <!-- Account not linked to an employee (plan §16 edge case) -->
    <div
      v-if="!employee && !showManagerPanel"
      class="mt-4"
    >
      <EmptyState
        icon="👤"
        text="Tài khoản chưa liên kết nhân viên"
        subtext="Vui lòng liên hệ HR để được gán Employee."
      />
    </div>

    <template v-else-if="employee">
      <div class="mt-4 flex-1 max-w-3xl mx-auto w-full space-y-4">
        <!-- Header actions -->
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-sm text-app-text-secondary">
            <span class="text-app-text-muted">Kỳ phép:</span>
            <span class="font-semibold text-app-text-primary">{{ periodLabel }}</span>
          </div>
          <div class="flex gap-2">
            <AppButton
              variant="ghost"
              size="sm"
              :disabled="loading"
              @click="refresh"
            >
              <span class="mr-1">🔄</span>{{ loading ? 'Đang tải…' : 'Làm mới' }}
            </AppButton>
            <AppButton
              variant="primary"
              size="sm"
              @click="newLeave"
            >
              <span class="mr-1">＋</span>Xin nghỉ
            </AppButton>
          </div>
        </div>

        <!-- Leave balances -->
        <div>
          <div
            v-if="loadingBalance"
            class="flex justify-center py-6"
          >
            <LoadingSpinner />
          </div>
          <div
            v-else-if="balances.length"
            class="grid grid-cols-2 sm:grid-cols-3 gap-2"
          >
            <div
              v-for="b in balances"
              :key="b.leave_type"
              class="bg-app-surface border border-app-border rounded-2xl px-3 py-3"
            >
              <p class="text-xs text-app-text-muted truncate">
                {{ b.leave_type_name || b.leave_type }}
              </p>
              <p class="mt-1 text-2xl font-bold text-app-text-primary leading-none">
                {{ formatQty(b.balance_leaves) }}
              </p>
              <p class="mt-1 text-[11px] text-app-text-secondary">
                Còn lại · tổng {{ formatQty(b.total_leaves) }}
              </p>
              <p
                v-if="(b.leaves_pending_approval ?? 0) > 0"
                class="text-[11px] text-amber-500"
              >
                Chờ duyệt {{ formatQty(b.leaves_pending_approval) }}
              </p>
            </div>
          </div>
          <p
            v-else-if="metaError"
            class="text-xs text-amber-500 text-center px-4 py-2"
          >
            {{ metaError }}
          </p>
        </div>

        <!-- Applications -->
        <div>
          <div class="flex items-center justify-between mb-2">
            <h2 class="text-sm font-semibold text-app-text-primary">
              Đơn nghỉ phép
            </h2>
            <div class="w-full max-w-[260px]">
              <DateRangeFilter
                :date-from="filterFrom"
                :date-to="filterTo"
                @update:date-from="onFrom"
                @update:date-to="onTo"
              />
            </div>
          </div>

          <div
            v-if="loading"
            class="flex justify-center py-10"
          >
            <LoadingSpinner />
          </div>

          <p
            v-else-if="lastError && !applications.length"
            class="text-xs text-amber-500 text-center px-4 py-2"
          >
            {{ lastError }}
          </p>

          <EmptyState
            v-else-if="!applications.length"
            icon="📭"
            text="Chưa có đơn nghỉ phép"
            subtext="Nhấn “Xin nghỉ” để tạo yêu cầu nghỉ phép mới."
          />

          <ul
            v-else
            class="space-y-2"
          >
            <li
              v-for="app in applications"
              :key="app.name"
              class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
            >
              <div class="flex items-start gap-3">
                <div class="flex flex-col items-center justify-center w-12 shrink-0">
                  <span class="text-xl">{{ leaveIcon(app) }}</span>
                </div>

                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-semibold text-app-text-primary text-sm truncate">
                      {{ app.leave_type || 'Nghỉ phép' }}
                    </span>
                    <StatusBadge
                      v-if="appStatus(app)"
                      :status="appStatus(app)"
                    />
                    <span
                      v-if="app.vn_requires_blackout_approval"
                      class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300"
                      :title="app.vn_blackout_decision ? `Kỳ cấm nghỉ: ${app.vn_blackout_decision}` : 'Đơn chồng kỳ cấm nghỉ'"
                    >
                      ⛔ Cần duyệt HR
                    </span>
                  </div>

                  <p class="mt-1 text-xs text-app-text-secondary">
                    {{ dateRangeLabel(app) }}
                    <span
                      v-if="(app.total_leave_days ?? app.leave_days ?? 0) > 0"
                      class="text-app-text-muted"
                    >
                      · {{ formatQty(app.total_leave_days ?? app.leave_days) }} ngày
                    </span>
                  </p>

                  <p
                    v-if="app.description || app.reason"
                    class="mt-1 text-[11px] text-app-text-muted line-clamp-2"
                  >
                    {{ app.description || app.reason }}
                  </p>
                </div>

                <!-- Actions -->
                <div
                  v-if="canCancel(app)"
                  class="shrink-0"
                >
                  <AppButton
                    variant="ghost"
                    size="sm"
                    @click="onCancel(app)"
                  >
                    {{ isCancellable(app) ? 'Hủy đơn' : 'Xin hủy' }}
                  </AppButton>
                </div>
              </div>
            </li>
          </ul>
        </div>

        <!-- My cancellation requests -->
        <div>
          <div class="flex items-center justify-between mb-2">
            <h2 class="text-sm font-semibold text-app-text-primary">
              Yêu cầu hủy của tôi
            </h2>
            <AppButton
              variant="ghost"
              size="sm"
              :disabled="loadingCancellations"
              @click="loadMyCancellations(employee)"
            >
              <span class="mr-1">🔄</span>{{ loadingCancellations ? '…' : 'Làm mới' }}
            </AppButton>
          </div>

          <div
            v-if="loadingCancellations"
            class="flex justify-center py-6"
          >
            <LoadingSpinner />
          </div>

          <p
            v-else-if="cancellationError && !cancellations.length"
            class="text-xs text-amber-500 text-center px-4 py-2"
          >
            {{ cancellationError }}
          </p>

          <EmptyState
            v-else-if="!cancellations.length"
            icon="🗂️"
            text="Chưa có yêu cầu hủy nào"
            subtext="Khi bạn xin hủy đơn đã duyệt, trạng thái sẽ theo dõi tại đây."
          />

          <ul
            v-else
            class="space-y-2"
          >
            <li
              v-for="c in cancellations"
              :key="c.name"
              class="bg-app-surface border border-app-border rounded-2xl px-4 py-3"
            >
              <div class="flex items-start gap-3">
                <div class="flex flex-col items-center justify-center w-10 shrink-0">
                  <span class="text-lg">{{ cancelIcon(c) }}</span>
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-semibold text-app-text-primary text-sm truncate">
                      {{ c.leave_application || 'Đơn nghỉ' }}
                    </span>
                    <StatusBadge
                      v-if="cancelStatus(c)"
                      :status="cancelStatus(c)"
                    />
                  </div>
                  <p
                    v-if="c.reason"
                    class="mt-1 text-[11px] text-app-text-muted line-clamp-2"
                  >
                    “{{ c.reason }}”
                  </p>
                  <p
                    v-if="c.rejection_reason"
                    class="mt-1 text-[11px] text-red-500 line-clamp-2"
                  >
                    Từ chối: {{ c.rejection_reason }}
                  </p>
                </div>
              </div>
            </li>
          </ul>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
/**
 * LeaveView — Employee "Nghỉ phép" (plan v5 Milestone-2).
 *
 * Shows the employee's leave balances (StatTile-like cards) and the list of
 * their leave applications (status, date range, days). Draft/Pending apps can
 * be cancelled outright; Approved apps can have a cancellation requested.
 *
 * Additionally, for HR Manager / Admin accounts it renders a manager inbox for
 * approving/rejecting leave-cancellation requests, and every employee sees a
 * "Yêu cầu hủy của tôi" section tracking their own cancellation requests.
 * Degrades gracefully if the gege_hr leave backend is not shipped yet.
 */
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import StatusBadge from '../components/StatusBadge.vue'
import AppButton from '../components/AppButton.vue'
import DateRangeFilter from '../components/DateRangeFilter.vue'
import { useHrAuth } from '../composables/useHrAuth.js'
import { useLeave } from '../composables/useLeave.js'
import { useNotify } from '../composables/useNotify.js'
import { formatQty } from '../utils/format.js'

const router = useRouter()
const { employee, isHrManager, isAdmin } = useHrAuth()
const notify = useNotify()
const {
  balances,
  applications,
  cancellations,
  allCancellations,
  pendingApprovals,
  approvalOptions,
  cancellationOptions,
  loadingApplications: loading,
  loadingBalance,
  loadingCancellations,
  loadingAllCancellations,
  loadingPendingApprovals,
  loadingApprovalOptions,
  loadingCancellationOptions,
  approvingId,
  rejectingId,
  approvingLeave,
  rejectingLeave,
  bulkApproving,
  bulkRejecting,
  bulkApprovingCancellations,
  bulkRejectingCancellations,
  cancellationError,
  allCancellationError,
  pendingApprovalsError,
  blackoutOnly,
  filterEmployee,
  filterDepartment,
  cancelFilterEmployee,
  cancelFilterDepartment,
  loadApplications,
  loadMyCancellations,
  loadAllCancellations,
  loadCancellationOptions,
  loadPendingApprovals,
  loadApprovalOptions,
  bulkApprove,
  bulkReject,
  bulkApproveCancellations,
  bulkRejectCancellations,
  approveCancellation,
  rejectCancellation,
  approveLeave,
  rejectLeave,
  ensureMetadata,
  cancelDraftOrPending,
  requestCancellation,
  lastError,
} = useLeave()

const showManagerPanel = computed(() => isHrManager.value || isAdmin.value)

const filterFrom = ref('')
const filterTo = ref('')
const metaError = ref('')

const periodLabel = computed(() => `${new Date().getFullYear()}`)

// Cancellation requests still awaiting action (Draft / Pending Manager / Pending HR).
const pendingCancellations = computed(() =>
  allCancellations.value.filter(c => isCancellablePending(c))
)

// Count of Open Leave Applications stamped as overlapping a blackout window.
const blackoutCount = computed(() =>
  pendingApprovals.value.filter(a => a.vn_requires_blackout_approval).length,
)

// Bulk-triage selection (session 43) — only still-pending rows are selectable.
const selected = ref(new Set())
const approvableRows = computed(() => pendingApprovals.value.filter(a => !decided(a)))
const selectedNames = computed(() =>
  approvableRows.value.filter(a => selected.value.has(a.name)).map(a => a.name),
)
const allSelected = computed(
  () => approvableRows.value.length > 0 && selectedNames.value.length === approvableRows.value.length,
)
const someSelected = computed(() => selectedNames.value.length > 0 && !allSelected.value)

// Filter-select options sourced from the backend (distinct values in the queue).
const departmentOptions = computed(() => approvalOptions.value.departments || [])
const employeeOptions = computed(() => approvalOptions.value.employees || [])
const bulkBusy = computed(() => bulkApproving.value || bulkRejecting.value)

// Cancellation inbox filter options (mirror the approval-queue selects).
const cancelDepartmentOptions = computed(() => cancellationOptions.value.departments || [])
const cancelEmployeeOptions = computed(() => cancellationOptions.value.employees || [])

// Bulk-triage selection for the cancellation inbox — only still-pending rows.
const selectedCancel = ref(new Set())
const approvableCancellations = computed(() => pendingCancellations.value)
const selectedCancelNames = computed(() =>
  approvableCancellations.value.filter(c => selectedCancel.value.has(c.name)).map(c => c.name),
)
const allCancelSelected = computed(
  () =>
    approvableCancellations.value.length > 0 &&
    selectedCancelNames.value.length === approvableCancellations.value.length,
)
const someCancelSelected = computed(
  () => selectedCancelNames.value.length > 0 && !allCancelSelected.value,
)
const bulkCancelBusy = computed(
  () => bulkApprovingCancellations.value || bulkRejectingCancellations.value,
)

function toggleRow(app) {
  if (decided(app)) return
  const next = new Set(selected.value)
  if (next.has(app.name)) next.delete(app.name)
  else next.add(app.name)
  selected.value = next
}

function toggleAll() {
  if (allSelected.value) {
    selected.value = new Set()
  } else {
    selected.value = new Set(approvableRows.value.map(a => a.name))
  }
}

function clearSelection() {
  selected.value = new Set()
}

function appStatus(app) {
  return app.vn_workflow_state || app.status || app.workflow_state || ''
}

function cancelStatus(c) {
  return c.workflow_state || c.status || ''
}

// Draft / Pending → cancellable outright; Approved → request cancellation.
function isCancellable(app) {
  const s = String(appStatus(app)).toLowerCase()
  return s === 'draft' || s.includes('pending') || s === 'open'
}
function canCancel(app) {
  const s = String(appStatus(app)).toLowerCase()
  return isCancellable(app) || s === 'approved' || s === 'submitted'
}

function isCancellablePending(c) {
  const s = String(cancelStatus(c)).toLowerCase()
  return s === 'draft' || s.includes('pending')
}

function leaveIcon(app) {
  const s = String(appStatus(app)).toLowerCase()
  if (s === 'approved') return '✅'
  if (s.includes('reject') || s === 'cancelled') return '⛔'
  return '🏖️'
}

function cancelIcon(c) {
  const s = String(cancelStatus(c)).toLowerCase()
  if (s === 'approved') return '✅'
  if (s.includes('reject')) return '⛔'
  if (s.includes('pending') || s === 'draft') return '⏳'
  return '🗂️'
}

function initialsOf(c) {
  const name = c.employee_name || c.employee || ''
  return (name.split(/\s+/).filter(Boolean).slice(-2).map(w => w[0] || '').join('') || '?').toUpperCase()
}

function dateRangeLabel(app) {
  const f = app.from_date
  const t = app.to_date
  if (!f && !t) return '—'
  if (f && t && f !== t) return `${f} → ${t}`
  return f || t
}

function newLeave() {
  router.push('/leave/new')
}

function onFrom(v) {
  filterFrom.value = v
  refreshApplications()
}
function onTo(v) {
  filterTo.value = v
  refreshApplications()
}

async function refreshApplications() {
  if (!employee.value) return
  await loadApplications(employee.value, filterFrom.value, filterTo.value).catch(() => {})
}

async function refresh() {
  const tasks = []
  if (employee.value) {
    metaError.value = ''
    tasks.push(
      ensureMetadata(employee.value)
        .then(() => {})
        .catch(() => { metaError.value = 'Không tải được thông tin phép (backend chưa sẵn sàng).' }),
      refreshApplications(),
      loadMyCancellations(employee.value).catch(() => {}),
    )
  }
  if (showManagerPanel.value) {
    tasks.push(loadAllCancellations().catch(() => {}))
    tasks.push(loadCancellationOptions().catch(() => {}))
    tasks.push(loadPendingApprovals().catch(() => {}))
  }
  await Promise.allSettled(tasks)
}

async function refreshInbox() {
  clearCancelSelection()
  await Promise.allSettled([
    loadAllCancellations().catch(() => {}),
    loadCancellationOptions().catch(() => {}),
  ])
}

/** Re-query the cancellation inbox whenever a department/employee filter changes. */
async function onCancelFilterChange() {
  clearCancelSelection()
  await loadAllCancellations().catch(() => {})
}

function onSelectCancelDepartment(e) {
  cancelFilterDepartment.value = e.target.value
  onCancelFilterChange()
}

function onSelectCancelEmployee(e) {
  cancelFilterEmployee.value = e.target.value
  onCancelFilterChange()
}

/** Clear every cancellation-inbox filter and re-query. */
async function clearCancelFilters() {
  cancelFilterEmployee.value = ''
  cancelFilterDepartment.value = ''
  await onCancelFilterChange()
}

async function refreshApprovals() {
  clearSelection()
  await Promise.allSettled([
    loadPendingApprovals(),
    loadApprovalOptions(),
  ])
}

/** Re-query the inbox whenever a department/employee filter changes. */
async function onFilterChange() {
  clearSelection()
  await loadPendingApprovals().catch(() => {})
}

function onSelectDepartment(e) {
  filterDepartment.value = e.target.value
  onFilterChange()
}

function onSelectEmployee(e) {
  filterEmployee.value = e.target.value
  onFilterChange()
}

/** Clear every inbox filter and re-query. */
async function clearFilters() {
  filterEmployee.value = ''
  filterDepartment.value = ''
  blackoutOnly.value = false
  await onFilterChange()
}

async function onBulkApprove() {
  const names = selectedNames.value
  if (!names.length) return
  const ok = await notify.confirm(`Duyệt ${names.length} đơn nghỉ phép đang chọn?`)
  if (!ok) return
  try {
    const res = await bulkApprove(names)
    clearSelection()
    const okCount = res?.counts?.succeeded ?? names.length
    const failCount = res?.counts?.failed ?? 0
    if (failCount > 0) {
      notify.warn(`Đã duyệt ${okCount}/${names.length}. ${failCount} đơn không duyệt được — xem lại.`)
    } else {
      notify.success(`Đã duyệt ${okCount} đơn nghỉ phép`)
    }
  } catch (err) {
    notify.error(err?.message || 'Không duyệt hàng loạt được')
  }
}

async function onBulkReject() {
  const names = selectedNames.value
  if (!names.length) return
  const reason = window.prompt(`Lý do từ chối ${names.length} đơn nghỉ đang chọn?`)
  if (!reason || !reason.trim()) return
  try {
    const res = await bulkReject(names, reason.trim())
    clearSelection()
    const okCount = res?.counts?.succeeded ?? names.length
    const failCount = res?.counts?.failed ?? 0
    if (failCount > 0) {
      notify.warn(`Đã từ chối ${okCount}/${names.length}. ${failCount} đơn không xử lý được — xem lại.`)
    } else {
      notify.success(`Đã từ chối ${okCount} đơn nghỉ phép`)
    }
  } catch (err) {
    notify.error(err?.message || 'Không từ chối hàng loạt được')
  }
}

// A leave row is already decided once its status has left the "Open" pending
// state (covers the optimistic-patch window before the inbox refresh drops it).
function decided(app) {
  const s = String(app.status || '').toLowerCase()
  return s === 'approved' || s === 'rejected' || s === 'cancelled'
}

async function onApproveLeave(app) {
  const ok = await notify.confirm(
    `Duyệt đơn nghỉ "${app.leave_type || ''}" của ${app.employee_name || app.employee || '?'}?`,
  )
  if (!ok) return
  try {
    await approveLeave(app.name)
    notify.success('Đã duyệt đơn nghỉ phép')
  } catch (err) {
    notify.error(err?.message || 'Không duyệt được đơn nghỉ')
  }
}

async function onRejectLeave(app) {
  const reason = window.prompt('Lý do từ chối đơn nghỉ?')
  if (!reason || !reason.trim()) return
  try {
    await rejectLeave(app.name, reason.trim())
    notify.success('Đã từ chối đơn nghỉ phép')
  } catch (err) {
    notify.error(err?.message || 'Không từ chối được đơn nghỉ')
  }
}

async function onCancel(app) {
  if (isCancellable(app)) {
    const ok = await notify.confirm(`Hủy đơn nghỉ "${app.leave_type || ''}"?`)
    if (!ok) return
    try {
      await cancelDraftOrPending(app.name, employee.value)
      notify.success('Đã hủy đơn nghỉ phép')
    } catch (err) {
      notify.error(err?.message || 'Không hủy được đơn')
    }
  } else {
    const reason = window.prompt('Lý do xin hủy đơn nghỉ đã duyệt?')
    if (!reason || !reason.trim()) return
    try {
      await requestCancellation(app.name, reason.trim(), employee.value)
      notify.success('Đã gửi yêu cầu hủy, chờ HR/Manager duyệt')
    } catch (err) {
      notify.error(err?.message || 'Không gửi được yêu cầu hủy')
    }
  }
}

async function onApprove(c) {
  const ok = await notify.confirm(
    `Duyệt hủy đơn "${c.leave_application || ''}" của ${c.employee_name || c.employee || '?'}?\nĐơn nghỉ phép sẽ bị hủy và hoàn phép.`,
  )
  if (!ok) return
  try {
    await approveCancellation(c.name, employee.value)
    notify.success('Đã duyệt hủy đơn nghỉ phép')
  } catch (err) {
    notify.error(err?.message || 'Không duyệt được yêu cầu hủy')
  }
}

async function onReject(c) {
  const reason = window.prompt('Lý do từ chối yêu cầu hủy?')
  if (!reason || !reason.trim()) return
  try {
    await rejectCancellation(c.name, reason.trim(), employee.value)
    notify.success('Đã từ chối yêu cầu hủy')
  } catch (err) {
    notify.error(err?.message || 'Không từ chối được yêu cầu hủy')
  }
}

// --- Cancellation bulk-triage (mirror of the leave-approval bulk bar). -----
function toggleCancelRow(c) {
  if (!isCancellablePending(c)) return
  const next = new Set(selectedCancel.value)
  if (next.has(c.name)) next.delete(c.name)
  else next.add(c.name)
  selectedCancel.value = next
}

function toggleAllCancel() {
  if (allCancelSelected.value) {
    selectedCancel.value = new Set()
  } else {
    selectedCancel.value = new Set(approvableCancellations.value.map(c => c.name))
  }
}

function clearCancelSelection() {
  selectedCancel.value = new Set()
}

async function onBulkApproveCancel() {
  const names = selectedCancelNames.value
  if (!names.length) return
  const ok = await notify.confirm(`Duyệt hủy ${names.length} yêu cầu đang chọn? Đơn nghỉ phép liên kết sẽ bị hủy.`)
  if (!ok) return
  try {
    const res = await bulkApproveCancellations(names, employee.value)
    clearCancelSelection()
    const okCount = res?.counts?.succeeded ?? names.length
    const failCount = res?.counts?.failed ?? 0
    if (failCount > 0) {
      notify.warn(`Đã duyệt hủy ${okCount}/${names.length}. ${failCount} yêu cầu không xử lý được — xem lại.`)
    } else {
      notify.success(`Đã duyệt hủy ${okCount} yêu cầu`)
    }
  } catch (err) {
    notify.error(err?.message || 'Không duyệt hủy hàng loạt được')
  }
}

async function onBulkRejectCancel() {
  const names = selectedCancelNames.value
  if (!names.length) return
  const reason = window.prompt(`Lý do từ chối ${names.length} yêu cầu hủy đang chọn?`)
  if (!reason || !reason.trim()) return
  try {
    const res = await bulkRejectCancellations(names, reason.trim(), employee.value)
    clearCancelSelection()
    const okCount = res?.counts?.succeeded ?? names.length
    const failCount = res?.counts?.failed ?? 0
    if (failCount > 0) {
      notify.warn(`Đã từ chối ${okCount}/${names.length}. ${failCount} yêu cầu không xử lý được — xem lại.`)
    } else {
      notify.success(`Đã từ chối ${okCount} yêu cầu hủy`)
    }
  } catch (err) {
    notify.error(err?.message || 'Không từ chối hàng loạt được')
  }
}

onMounted(refresh)
</script>

<style scoped>
.hr-input {
  width: 100%;
  border: 1px solid var(--app-border, #e5e7eb);
  border-radius: 0.5rem;
  padding: 0.5rem 0.75rem;
  font-size: 0.875rem;
  background: var(--app-bg, #fff);
  color: var(--app-text-primary, #111);
  outline: none;
  transition: border-color 0.15s ease;
}
.hr-input:focus {
  border-color: var(--app-primary, #6366f1);
  box-shadow: 0 0 0 1px var(--app-primary, #6366f1);
}
</style>
