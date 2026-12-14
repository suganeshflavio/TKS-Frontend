"use client";

import { useState } from "react";
import {
  Button,
  Card,
  Empty,
  Input,
  Pagination,
  Progress,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import {
  type WatchHistoryItem,
  useGetWatchHistoryQuery,
} from "@/store/features/watchHistoryApi";

const { Title, Text } = Typography;

const formatDateTime = (value?: string) => {
  if (!value) {
    return "-";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

export const formatWatchDuration = (totalSeconds: number) => {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
};

const formatClock = (totalSeconds: number) => {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
};

export default function WatchHistory() {
  const [searchText, setSearchText] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const { data, isFetching, refetch } = useGetWatchHistoryQuery({
    page,
    limit,
    search: searchText.trim() || undefined,
  });

  const records = data?.records ?? [];
  const total = data?.total ?? 0;

  const columns: ColumnsType<WatchHistoryItem> = [
    {
      title: "Student",
      key: "student",
      render: (_, record) => (
        <div style={{ display: "flex", flexDirection: "column" }}>
          <Space size={6} wrap>
            <Text strong>{record.user?.name || "Unknown Student"}</Text>
            {record.user?.class ? <Tag>{record.user.class}</Tag> : null}
          </Space>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {[record.user?.email, record.user?.mobile].filter(Boolean).join(" • ") || "-"}
          </Text>
        </div>
      ),
    },
    {
      title: "Video",
      key: "video",
      render: (_, record) => (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <Space size={6}>
            <PlayCircleOutlined style={{ color: "#C88A26" }} />
            <Text strong>{record.video?.videoName || "-"}</Text>
          </Space>
          {record.topic?.name ? (
            <Tag style={{ width: "fit-content" }}>{record.topic.name}</Tag>
          ) : null}
        </div>
      ),
    },
    {
      title: "Watched Time",
      key: "watchedSeconds",
      render: (_, record) => (
        <Tag icon={<ClockCircleOutlined />} color="gold">
          {formatWatchDuration(record.watchedSeconds)}
        </Tag>
      ),
    },
    {
      title: "Progress",
      key: "progress",
      width: 210,
      render: (_, record) => {
        const duration = record.videoDurationSeconds || 0;
        const position = record.lastPositionSeconds || 0;
        const percent =
          duration > 0
            ? Math.min(100, Math.round((position / duration) * 100))
            : record.completed
              ? 100
              : 0;

        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <Space size={6}>
              <Tag
                icon={record.completed ? <CheckCircleOutlined /> : undefined}
                color={record.completed ? "green" : "blue"}
              >
                {record.completed ? "Completed" : "In Progress"}
              </Tag>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {duration > 0
                  ? `${formatClock(position)} / ${formatClock(duration)}`
                  : position > 0
                    ? `At ${formatClock(position)}`
                    : "-"}
              </Text>
            </Space>
            {duration > 0 ? (
              <Progress
                percent={percent}
                size="small"
                strokeColor={record.completed ? "#0E5C38" : "#C88A26"}
                showInfo={false}
              />
            ) : null}
          </div>
        );
      },
    },
    {
      title: "Started",
      key: "startedAt",
      render: (_, record) => (
        <Text type="secondary" style={{ fontSize: 12 }}>
          {formatDateTime(record.startedAt)}
        </Text>
      ),
    },
    {
      title: "Last Watched",
      key: "lastWatchedAt",
      render: (_, record) => (
        <Text style={{ fontSize: 12 }}>{formatDateTime(record.lastWatchedAt)}</Text>
      ),
    },
  ];

  return (
    <Card style={{ borderRadius: 8 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <Space
          align="center"
          style={{ display: "flex", justifyContent: "space-between", width: "100%" }}
          wrap
        >
          <div>
            <Title level={4} style={{ margin: 0 }}>
              Video Watch History
            </Title>
            <Text type="secondary">
              Track which students watched each video and how long they watched.
            </Text>
          </div>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => refetch()}
            loading={isFetching}
          >
            Refresh
          </Button>
        </Space>

        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Search by student name, email, mobile, video, or topic"
          value={searchText}
          onChange={(event) => {
            setPage(1);
            setSearchText(event.target.value);
          }}
        />

        {isFetching && records.length === 0 ? (
          <div style={{ display: "flex", justifyContent: "center", padding: 40 }}>
            <Spin />
          </div>
        ) : (
          <>
            {records.length === 0 ? (
              <Empty description="No video watch history found." />
            ) : (
              <Table<WatchHistoryItem>
                rowKey="id"
                columns={columns}
                dataSource={records}
                size="small"
                loading={isFetching}
                pagination={false}
                scroll={{ x: 960 }}
              />
            )}
            {(records.length > 0 || page > 1 || total > 0) && (
              <Pagination
                current={page}
                pageSize={limit}
                total={total}
                showSizeChanger
                showTotal={(t, range) => (t > 0 ? `${range[0]}-${range[1]} of ${t}` : "")}
                onChange={(nextPage, nextPageSize) => {
                  setPage(nextPageSize !== limit ? 1 : nextPage);
                  setLimit(nextPageSize);
                }}
                style={{ alignSelf: "flex-end" }}
              />
            )}
          </>
        )}
      </div>
    </Card>
  );
}
