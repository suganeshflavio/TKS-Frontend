"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Button,
  Card,
  Popconfirm,
  Form,
  Input,
  Modal,
  Space,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  Upload,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import type { UploadProps } from "antd";
import {
  CheckCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  FileImageOutlined,
  LinkOutlined,
  PlusOutlined,
  SearchOutlined,
  StopOutlined,
  VideoCameraOutlined,
} from "@ant-design/icons";
import { skipToken } from "@reduxjs/toolkit/query";
import {
  type VideoItem,
  useCreateVideoMutation,
  useGetVideoByIdQuery,
  useGetVideoUploadUrlMutation,
  useGetVideoThumbnailUploadUrlMutation,
  useGetVideosQuery,
  usePermanentDeleteVideoMutation,
  useUpdateVideoMutation,
} from "@/store/features/videosApi";
import LinkToTopicModal from "../modals/LinkToTopicModal";
import { getErrorMessage } from "@/utils/error";
import { pickList, pickTotal } from "@/utils/pagination";

const { Title, Text } = Typography;

type VideoFormValues = {
  videoName: string;
  description?: string;
  duration?: string;
};

const MAX_VIDEO_SIZE_MB = 2048;
const MAX_THUMBNAIL_SIZE_MB = 10;

const beforeUploadThumbnailFile = (file: File) => {
  const isImage = file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file.name);

  if (!isImage) {
    message.error("Only image files (PNG, JPG, WEBP) are allowed.");
    return Upload.LIST_IGNORE;
  }

  const isWithinSizeLimit = file.size / 1024 / 1024 <= MAX_THUMBNAIL_SIZE_MB;

  if (!isWithinSizeLimit) {
    message.error(`Thumbnail must be smaller than ${MAX_THUMBNAIL_SIZE_MB} MB.`);
    return Upload.LIST_IGNORE;
  }

  return true;
};

const beforeUploadVideoFile = (file: File) => {
  const isMp4 = file.name.toLowerCase().endsWith(".mp4") || file.type === "video/mp4";

  if (!isMp4) {
    message.error("Only .mp4 files are allowed.");
    return Upload.LIST_IGNORE;
  }

  const isWithinSizeLimit = file.size / 1024 / 1024 <= MAX_VIDEO_SIZE_MB;

  if (!isWithinSizeLimit) {
    message.error(`Video must be smaller than ${MAX_VIDEO_SIZE_MB} MB.`);
    return Upload.LIST_IGNORE;
  }

  return true;
};

export default function Videos() {
  const [form] = Form.useForm<VideoFormValues>();
  const [searchText, setSearchText] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [statusUpdatingId, setStatusUpdatingId] = useState<string | null>(null);
  const [statusTab, setStatusTab] = useState<"active" | "blocked">("active");
  const [viewVideoRecord, setViewVideoRecord] = useState<VideoItem | null>(null);
  const [viewThumbnailModal, setViewThumbnailModal] = useState<{
    url: string;
    title: string;
    fileName?: string;
  } | null>(null);
  const [linkTopicVideo, setLinkTopicVideo] = useState<VideoItem | null>(null);
  const [videoUploadResult, setVideoUploadResult] = useState<{
    videoFileId: string;
    videoFileName: string;
    videoSize?: number;
  } | null>(null);
  const [isUploadingVideo, setIsUploadingVideo] = useState(false);
  const [videoFileRemoved, setVideoFileRemoved] = useState(false);

  const [thumbnailUploadResult, setThumbnailUploadResult] = useState<{
    thumbnailFileId: string;
    thumbnailFileName: string;
    previewUrl?: string;
  } | null>(null);
  const [isUploadingThumbnail, setIsUploadingThumbnail] = useState(false);
  const [thumbnailFileRemoved, setThumbnailFileRemoved] = useState(false);

  const { data, isFetching, refetch } = useGetVideosQuery({
    page,
    limit,
    search: searchText || undefined,
    isActive: statusTab === "active",
  });

  const videos = useMemo(() => {
    return pickList<VideoItem>(data, ["data", "items", "results", "rows", "videos"]).filter((video) => {
      const isActive = (video.isActive ?? video.IsActive) !== false;
      return isActive === (statusTab === "active");
    });
  }, [data, statusTab]);

  const videoDetailArgs = editingId ?? skipToken;
  const { data: videoDetail, isFetching: isLoadingVideoDetail } = useGetVideoByIdQuery(videoDetailArgs);

  const [createVideo, { isLoading: isCreating }] = useCreateVideoMutation();
  const [updateVideo, { isLoading: isUpdating }] = useUpdateVideoMutation();
  const [permanentDeleteVideo] = usePermanentDeleteVideoMutation();
  const [getVideoUploadUrl] = useGetVideoUploadUrlMutation();
  const [getVideoThumbnailUploadUrl] = useGetVideoThumbnailUploadUrlMutation();

  const total = useMemo(() => pickTotal(data, videos.length), [data, videos.length]);

  useEffect(() => {
    if (!videoDetail || !editingId) {
      return;
    }

    form.setFieldsValue({
      videoName: videoDetail.videoName ?? videoDetail.title ?? "",
      description: videoDetail.description,
      duration: videoDetail.duration,
    });
  }, [editingId, form, videoDetail]);

  const existingVideoUpload = useMemo(() => {
    if (!editingId || !videoDetail?.videoFileId || !videoDetail?.videoFileName) {
      return null;
    }

    return {
      videoFileId: videoDetail.videoFileId,
      videoFileName: videoDetail.videoFileName,
      videoSize: videoDetail.videoSize,
    };
  }, [editingId, videoDetail]);

  const effectiveVideoUpload = videoUploadResult ?? (videoFileRemoved ? null : existingVideoUpload);

  const existingThumbnailUpload = useMemo(() => {
    if (!editingId || !videoDetail?.thumbnailFileId || !videoDetail?.thumbnailFileName) {
      return null;
    }

    return {
      thumbnailFileId: videoDetail.thumbnailFileId,
      thumbnailFileName: videoDetail.thumbnailFileName,
      previewUrl: videoDetail.thumbnailUrl ?? undefined,
    };
  }, [editingId, videoDetail]);

  const effectiveThumbnailUpload =
    thumbnailUploadResult ?? (thumbnailFileRemoved ? null : existingThumbnailUpload);

  const resetModal = () => {
    setOpen(false);
    setEditingId(null);
    setVideoUploadResult(null);
    setVideoFileRemoved(false);
    setThumbnailUploadResult(null);
    setThumbnailFileRemoved(false);
    form.resetFields();
  };

  const onSubmit = async (values: VideoFormValues) => {
    if (!effectiveVideoUpload) {
      message.error("Upload an MP4 file before saving.");
      return;
    }

    const body: Partial<VideoItem> = {
      videoName: values.videoName.trim(),
      description: values.description?.trim(),
      duration: values.duration?.trim(),
      videoFileId: effectiveVideoUpload.videoFileId,
      videoFileName: effectiveVideoUpload.videoFileName,
      videoSize: effectiveVideoUpload.videoSize,
      thumbnailFileId: effectiveThumbnailUpload?.thumbnailFileId ?? null,
      thumbnailFileName: effectiveThumbnailUpload?.thumbnailFileName ?? null,
    };

    try {
      if (editingId) {
        await updateVideo({ id: editingId, body }).unwrap();
        message.success("Video updated successfully.");
      } else {
        await createVideo(body).unwrap();
        message.success("Video created successfully.");
      }

      resetModal();
      refetch();
    } catch (error: unknown) {
      message.error(getErrorMessage(error, "Unable to save video."));
    }
  };

  const onToggleVideoBlocked = async (record: VideoItem) => {
    const id = record.id;
    const nextActive = !((record.isActive ?? record.IsActive) !== false);

    try {
      setStatusUpdatingId(id);
      await updateVideo({
        id,
        body: { isActive: nextActive },
      }).unwrap();
      message.success(`Video ${nextActive ? "unblocked" : "blocked"} successfully.`);
      if (page > 1 && videos.length === 1) {
        setPage((prev) => Math.max(1, prev - 1));
      } else {
        refetch();
      }
    } catch (error: unknown) {
      message.error(getErrorMessage(error, "Unable to update video status."));
    } finally {
      setStatusUpdatingId(null);
    }
  };

  const onDeleteVideo = async (record: VideoItem) => {
    const id = record.id;

    try {
      setDeletingId(id);
      await permanentDeleteVideo(id).unwrap();
      message.success("Video deleted successfully.");
      if (page > 1 && videos.length === 1) {
        setPage((prev) => Math.max(1, prev - 1));
      } else {
        refetch();
      }
    } catch (error: unknown) {
      message.error(getErrorMessage(error, "Unable to delete video."));
    } finally {
      setDeletingId(null);
    }
  };

  const handleVideoUploadRequest: NonNullable<UploadProps["customRequest"]> = async ({
    file,
    onProgress,
    onSuccess,
    onError,
  }) => {
    const uploadFile = file as File;

    try {
      setIsUploadingVideo(true);

      const presigned = await getVideoUploadUrl({ fileName: uploadFile.name }).unwrap();

      if (!presigned?.uploadUrl) {
        throw new Error(
          "The server did not return an upload URL. Check the /videos/upload-url response shape.",
        );
      }

      const b2Response = await new Promise<{ fileId: string; contentLength: number }>(
        (resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("POST", presigned.uploadUrl);

          Object.entries(presigned.headers ?? {}).forEach(([key, value]) => {
            xhr.setRequestHeader(key, value);
          });

          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) {
              onProgress?.({ percent: (event.loaded / event.total) * 100 });
            }
          };

          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              try {
                resolve(JSON.parse(xhr.responseText));
              } catch {
                reject(new Error("Unexpected response from storage upload."));
              }
            } else {
              reject(new Error("Upload failed."));
            }
          };
          xhr.onerror = () => reject(new Error("Upload failed."));
          xhr.send(uploadFile);
        },
      );

      setVideoUploadResult({
        videoFileId: b2Response.fileId,
        videoFileName: presigned.fileName,
        videoSize: b2Response.contentLength,
      });
      onSuccess?.(b2Response);
      message.success("Video uploaded successfully.");
    } catch (error: unknown) {
      onError?.(error as Error);
      message.error(getErrorMessage(error, "Unable to upload video."));
    } finally {
      setIsUploadingVideo(false);
    }
  };

  const handleThumbnailUploadRequest: NonNullable<UploadProps["customRequest"]> = async ({
    file,
    onProgress,
    onSuccess,
    onError,
  }) => {
    const uploadFile = file as File;

    try {
      setIsUploadingThumbnail(true);

      const presigned = await getVideoThumbnailUploadUrl({ fileName: uploadFile.name }).unwrap();

      if (!presigned?.uploadUrl) {
        throw new Error(
          "The server did not return an upload URL. Check the /videos/thumbnail-upload-url response.",
        );
      }

      const b2Response = await new Promise<{ fileId: string; contentLength: number }>(
        (resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("POST", presigned.uploadUrl);

          Object.entries(presigned.headers ?? {}).forEach(([key, value]) => {
            xhr.setRequestHeader(key, value);
          });

          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) {
              onProgress?.({ percent: (event.loaded / event.total) * 100 });
            }
          };

          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              try {
                resolve(JSON.parse(xhr.responseText));
              } catch {
                reject(new Error("Unexpected response from storage upload."));
              }
            } else {
              reject(new Error("Upload failed."));
            }
          };
          xhr.onerror = () => reject(new Error("Upload failed."));
          xhr.send(uploadFile);
        },
      );

      const previewUrl = URL.createObjectURL(uploadFile);
      setThumbnailUploadResult({
        thumbnailFileId: b2Response.fileId,
        thumbnailFileName: presigned.fileName,
        previewUrl,
      });
      setThumbnailFileRemoved(false);
      onSuccess?.(b2Response);
      message.success("Thumbnail uploaded successfully.");
    } catch (error: unknown) {
      onError?.(error as Error);
      message.error(getErrorMessage(error, "Unable to upload thumbnail."));
    } finally {
      setIsUploadingThumbnail(false);
    }
  };

  const columns: ColumnsType<VideoItem> = [
    {
      title: "Video Name",
      key: "video",
      render: (_, record) => (
        <Space align="center" size={12}>
          {record.thumbnailUrl ? (
            <Tooltip title="Click to view thumbnail">
              <div
                role="button"
                tabIndex={0}
                onClick={() =>
                  setViewThumbnailModal({
                    url: record.thumbnailUrl!,
                    title: record.videoName ?? record.title ?? "Video",
                    fileName: record.thumbnailFileName ?? undefined,
                  })
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    setViewThumbnailModal({
                      url: record.thumbnailUrl!,
                      title: record.videoName ?? record.title ?? "Video",
                      fileName: record.thumbnailFileName ?? undefined,
                    });
                  }
                }}
                style={{
                  position: "relative",
                  width: 48,
                  height: 34,
                  borderRadius: 4,
                  overflow: "hidden",
                  border: "1px solid #d9d9d9",
                  cursor: "pointer",
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "#000",
                }}
              >
                <img
                  src={record.thumbnailUrl}
                  alt={record.videoName ?? "Thumbnail"}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    display: "block",
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    backgroundColor: "rgba(0, 0, 0, 0.45)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#fff",
                    opacity: 0,
                    transition: "opacity 0.2s ease",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.opacity = "1")}
                  onMouseLeave={(e) => (e.currentTarget.style.opacity = "0")}
                >
                  <EyeOutlined style={{ fontSize: 14 }} />
                </div>
              </div>
            </Tooltip>
          ) : (
            <div
              style={{
                width: 48,
                height: 34,
                borderRadius: 4,
                backgroundColor: "#f5f5f5",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#bfbfbf",
                flexShrink: 0,
                border: "1px solid #f0f0f0",
              }}
            >
              <VideoCameraOutlined style={{ fontSize: 16 }} />
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
            <Text strong>{record.videoName ?? record.title ?? "-"}</Text>
          </div>
        </Space>
      ),
    },
    {
      title: "Topics",
      key: "topics",
      render: (_, record) => (
        <Space size={4} wrap>
          {(record.topics ?? []).length > 0
            ? record.topics!.map((topic) => <Tag key={topic.id}>{topic.name}</Tag>)
            : <Text type="secondary">-</Text>}
        </Space>
      ),
    },
    {
      title: "Media",
      key: "media",
      render: (_, record) => (
        <Button
          icon={<VideoCameraOutlined />}
          size="small"
          disabled={!record.videoUrl}
          onClick={() => setViewVideoRecord(record)}
        >
          Video
        </Button>
      ),
    },
    {
      title: "Action",
      key: "action",
      render: (_, record) => (
        <Space wrap>
          <Button
            icon={<LinkOutlined />}
            size="small"
            onClick={() => setLinkTopicVideo(record)}
          >
            Link to Topic
          </Button>
          <Button
            icon={<EditOutlined />}
            color="primary"
            size="small"
            variant="text"
            onClick={() => {
              setEditingId(record.id);
              setOpen(true);
            }}
          >
            Edit
          </Button>
          {statusTab === "active" ? (
            <Popconfirm
              title="Block this video?"
              okText="Block"
              cancelText="Cancel"
              okButtonProps={{ danger: true, loading: statusUpdatingId === record.id }}
              onConfirm={() => onToggleVideoBlocked(record)}
            >
              <Button icon={<StopOutlined />} size="small" color="danger" variant="filled" loading={statusUpdatingId === record.id}>
                Block
              </Button>
            </Popconfirm>
          ) : (
            <Popconfirm
              title="Unblock this video?"
              okText="Unblock"
              cancelText="Cancel"
              okButtonProps={{ danger: true, loading: statusUpdatingId === record.id }}
              onConfirm={() => onToggleVideoBlocked(record)}
            >
              <Button icon={<CheckCircleOutlined />} color="danger" variant="filled" loading={statusUpdatingId === record.id}>
                Unblock
              </Button>
            </Popconfirm>
          )}
          <Popconfirm
            title="Delete this video?"
            description="This action cannot be undone."
            okText="Delete"
            cancelText="Cancel"
            okButtonProps={{ danger: true, loading: deletingId === record.id }}
            onConfirm={() => onDeleteVideo(record)}
          >
            <Button color="danger" variant="outlined" size="small" icon={<DeleteOutlined />} loading={deletingId === record.id}>
              Delete
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <>
      <LinkToTopicModal
        open={!!linkTopicVideo}
        kind="video"
        entityId={linkTopicVideo?.id}
        entityLabel={linkTopicVideo?.videoName}
        onClose={() => setLinkTopicVideo(null)}
      />
      <Card style={{ borderRadius: 8 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, width: "100%" }}>
          <Space align="center" style={{ display: "flex", justifyContent: "space-between" }} wrap>
            <div>
              <Title level={4} style={{ margin: 0 }}>
                Video Library
              </Title>
              <Text type="secondary">
                Create videos here, then link them to a Topic in Curriculum or to a Course.
              </Text>
            </div>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
              Add Video
            </Button>
          </Space>

          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search video by name"
            value={searchText}
            onChange={(event) => {
              setPage(1);
              setSearchText(event.target.value);
            }}
          />

          <Tabs
            activeKey={statusTab}
            onChange={(key) => {
              setStatusTab(key as "active" | "blocked");
              setPage(1);
            }}
            items={[
              { key: "active", label: "Active" },
              { key: "blocked", label: "Blocked" },
            ]}
          />

          <Table
            rowKey={(record) => record.id}
            columns={columns}
            dataSource={videos}
            size="small"
            loading={isFetching}
            pagination={{
              current: page,
              pageSize: limit,
              total,
              showSizeChanger: true,
              showTotal: (t, range) => (t > 0 ? `${range[0]}-${range[1]} of ${t}` : ""),
              onChange: (nextPage, nextPageSize) => {
                setPage(nextPageSize !== limit ? 1 : nextPage);
                setLimit(nextPageSize);
              },
            }}
            scroll={{ x: 900 }}
          />
        </div>

        <Modal
          title={editingId ? "Edit Video" : "Add Video"}
          open={open}
          maskClosable={false}
          width={600}
          onCancel={resetModal}
          onOk={() => form.submit()}
          confirmLoading={isCreating || isUpdating || isLoadingVideoDetail}
          centered
          destroyOnHidden
        >
          <Form form={form} layout="vertical" requiredMark={false} onFinish={onSubmit}>
            <Form.Item
              name="videoName"
              label="Video Name"
              rules={[{ required: true, message: "Video name is required." }]}
            >
              <Input placeholder="Example: Intro to Quadratics" />
            </Form.Item>

            <Form.Item label="Video Upload (MP4, max 2 GB)" required>
              <Upload
                accept=".mp4,video/mp4"
                maxCount={1}
                beforeUpload={beforeUploadVideoFile}
                customRequest={handleVideoUploadRequest}
                fileList={
                  effectiveVideoUpload
                    ? [
                        {
                          uid: "-2",
                          name:
                            effectiveVideoUpload.videoFileName.split("/").pop() ||
                            effectiveVideoUpload.videoFileName,
                          status: "done",
                        },
                      ]
                    : []
                }
                onRemove={() => {
                  setVideoUploadResult(null);
                  setVideoFileRemoved(true);
                }}
              >
                {!effectiveVideoUpload && (
                  <Button icon={<VideoCameraOutlined />} size="small" loading={isUploadingVideo}>
                    {isUploadingVideo ? "Uploading..." : "Select MP4"}
                  </Button>
                )}
              </Upload>
            </Form.Item>

            <Form.Item label="Thumbnail Image (optional: PNG, JPG, WEBP, max 10 MB)">
              <Upload
                accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                maxCount={1}
                listType="picture"
                beforeUpload={beforeUploadThumbnailFile}
                customRequest={handleThumbnailUploadRequest}
                onPreview={(file) => {
                  const previewUrl =
                    file.url ||
                    effectiveThumbnailUpload?.previewUrl ||
                    (file.originFileObj ? URL.createObjectURL(file.originFileObj) : "");
                  if (previewUrl) {
                    setViewThumbnailModal({
                      url: previewUrl,
                      title: form.getFieldValue("videoName") || "Thumbnail Preview",
                      fileName: effectiveThumbnailUpload?.thumbnailFileName,
                    });
                  }
                }}
                fileList={
                  effectiveThumbnailUpload
                    ? [
                        {
                          uid: "-3",
                          name:
                            effectiveThumbnailUpload.thumbnailFileName.split("/").pop() ||
                            "thumbnail.png",
                          status: "done",
                          url: effectiveThumbnailUpload.previewUrl,
                        },
                      ]
                    : []
                }
                onRemove={() => {
                  setThumbnailUploadResult(null);
                  setThumbnailFileRemoved(true);
                }}
              >
                {!effectiveThumbnailUpload && (
                  <Button
                    icon={<FileImageOutlined />}
                    size="small"
                    loading={isUploadingThumbnail}
                  >
                    {isUploadingThumbnail ? "Uploading..." : "Select Thumbnail"}
                  </Button>
                )}
              </Upload>
            </Form.Item>

            <Form.Item name="duration" label="Duration (optional)">
              <Input placeholder="Example: 12:04" />
            </Form.Item>

            <Form.Item name="description" label="Description">
              <Input.TextArea rows={4} placeholder="Optional description" />
            </Form.Item>
          </Form>
        </Modal>

        <Modal
          title="View Video"
          open={!!viewVideoRecord}
          onCancel={() => setViewVideoRecord(null)}
          footer={<Button onClick={() => setViewVideoRecord(null)}>Close</Button>}
          width={800}
          destroyOnHidden
        >
          {viewVideoRecord?.videoUrl ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <Text strong>{viewVideoRecord.videoName ?? viewVideoRecord.title ?? "Video"}</Text>
              <video
                controls
                src={viewVideoRecord.videoUrl}
                poster={viewVideoRecord.thumbnailUrl ?? undefined}
                style={{ width: "100%", maxHeight: 500 }}
              />
              <Space style={{ display: "flex", justifyContent: "space-between", width: "100%" }}>
                <a href={viewVideoRecord.videoUrl} target="_blank" rel="noopener noreferrer">
                  Open / download video
                </a>
                {viewVideoRecord.thumbnailUrl && (
                  <Button
                    type="link"
                    icon={<EyeOutlined />}
                    style={{ padding: 0 }}
                    onClick={() =>
                      setViewThumbnailModal({
                        url: viewVideoRecord.thumbnailUrl!,
                        title: viewVideoRecord.videoName ?? viewVideoRecord.title ?? "Video",
                        fileName: viewVideoRecord.thumbnailFileName ?? undefined,
                      })
                    }
                  >
                    View thumbnail in modal
                  </Button>
                )}
              </Space>
            </div>
          ) : (
            <Text type="secondary">No video uploaded for this record.</Text>
          )}
        </Modal>

        <Modal
          title="View Thumbnail"
          open={!!viewThumbnailModal}
          onCancel={() => setViewThumbnailModal(null)}
          footer={<Button onClick={() => setViewThumbnailModal(null)}>Close</Button>}
          width={720}
          centered
          destroyOnHidden
        >
          {viewThumbnailModal?.url ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <Text strong>{viewThumbnailModal.title || "Thumbnail Preview"}</Text>
              <div
                style={{
                  width: "100%",
                  maxHeight: 520,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "#1a1a1a",
                  borderRadius: 8,
                  overflow: "hidden",
                  padding: 8,
                }}
              >
                <img
                  src={viewThumbnailModal.url}
                  alt={viewThumbnailModal.title || "Thumbnail"}
                  style={{
                    maxWidth: "100%",
                    maxHeight: 500,
                    objectFit: "contain",
                    display: "block",
                    borderRadius: 4,
                  }}
                />
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  width: "100%",
                }}
              >
                <Text type="secondary">
                  {viewThumbnailModal.fileName
                    ? viewThumbnailModal.fileName.split("/").pop()
                    : ""}
                </Text>
                {/* <a
                  href={viewThumbnailModal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open original in new tab
                </a> */}
              </div>
            </div>
          ) : (
            <Text type="secondary">No thumbnail available.</Text>
          )}
        </Modal>
      </Card>
    </>
  );
}
