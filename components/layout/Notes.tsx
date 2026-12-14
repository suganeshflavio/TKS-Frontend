"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  Typography,
  Upload,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import type { UploadFile, UploadProps } from "antd";
import {
  CheckCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  FileTextOutlined,
  LinkOutlined,
  PlusOutlined,
  SearchOutlined,
  StopOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { skipToken } from "@reduxjs/toolkit/query";
import {
  type NotesItem,
  useCreateNotesMutation,
  useGetNotesByIdQuery,
  useGetNotesListQuery,
  useGetNotesUploadUrlMutation,
  usePermanentDeleteNotesMutation,
  useUpdateNotesMutation,
} from "@/store/features/notesApi";
import LinkToTopicModal from "../modals/LinkToTopicModal";
import { getErrorMessage } from "@/utils/error";
import { pickList, pickTotal } from "@/utils/pagination";

const { Title, Text } = Typography;

type NotesFormValues = {
  title: string;
  description?: string;
};

const MAX_FILE_SIZE_MB = 50;

const beforeUploadFile = (file: File) => {
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

  if (!isPdf) {
    message.error("Only PDF files are allowed.");
    return Upload.LIST_IGNORE;
  }

  const isWithinSizeLimit = file.size / 1024 / 1024 <= MAX_FILE_SIZE_MB;

  if (!isWithinSizeLimit) {
    message.error(`File must be smaller than ${MAX_FILE_SIZE_MB} MB.`);
    return Upload.LIST_IGNORE;
  }

  return true;
};

export default function Notes() {
  const [form] = Form.useForm<NotesFormValues>();
  const [searchText, setSearchText] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [statusUpdatingId, setStatusUpdatingId] = useState<string | null>(null);
  const [statusTab, setStatusTab] = useState<"active" | "blocked">("active");
  const [linkTopicNotes, setLinkTopicNotes] = useState<NotesItem | null>(null);
  const [notesUploadResult, setNotesUploadResult] = useState<{
    notesFileId: string;
    notesFileName: string;
    notesUrl?: string;
  } | null>(null);
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [notesFileRemoved, setNotesFileRemoved] = useState(false);
  const [uploadingFile, setUploadingFile] = useState<UploadFile | null>(null);
  const activeUploadXhrRef = useRef<XMLHttpRequest | null>(null);
  const uploadAttemptRef = useRef(0);

  const { data, isFetching, refetch } = useGetNotesListQuery({
    page,
    limit,
    search: searchText || undefined,
    isActive: statusTab === "active",
  });

  const notes = useMemo(() => {
    return pickList<NotesItem>(data, ["data", "items", "results", "rows", "notes"]).filter(
      (note) => (note.isActive !== false) === (statusTab === "active"),
    );
  }, [data, statusTab]);

  const total = useMemo(() => pickTotal(data, notes.length), [data, notes.length]);

  const notesDetailArgs = editingId ?? skipToken;
  const { data: notesDetail, isFetching: isLoadingNotesDetail } = useGetNotesByIdQuery(notesDetailArgs);

  const [createNotes, { isLoading: isCreating }] = useCreateNotesMutation();
  const [updateNotes, { isLoading: isUpdating }] = useUpdateNotesMutation();
  const [permanentDeleteNotes] = usePermanentDeleteNotesMutation();
  const [getNotesUploadUrl] = useGetNotesUploadUrlMutation();

  useEffect(() => {
    if (!notesDetail || !editingId || notesDetail.id !== editingId) {
      return;
    }

    form.setFieldsValue({
      title: notesDetail.title ?? "",
      description: notesDetail.description,
    });
  }, [editingId, form, notesDetail]);

  const existingNotesUpload = useMemo(() => {
    if (
      !editingId ||
      notesDetail?.id !== editingId ||
      (!notesDetail.notesFileName && !notesDetail.notesUrl)
    ) {
      return null;
    }

    return {
      notesFileId: notesDetail.notesFileId,
      notesFileName: notesDetail.notesFileName ?? "notes.pdf",
      notesUrl: notesDetail.notesUrl,
    };
  }, [editingId, notesDetail]);

  const effectiveNotesUpload =
    notesUploadResult ?? (notesFileRemoved ? null : existingNotesUpload);

  const cancelActivePdfUpload = () => {
    uploadAttemptRef.current += 1;
    activeUploadXhrRef.current?.abort();
    activeUploadXhrRef.current = null;
    setUploadingFile(null);
    setIsUploadingPdf(false);
  };

  const resetModal = () => {
    cancelActivePdfUpload();
    setOpen(false);
    setEditingId(null);
    setNotesUploadResult(null);
    setNotesFileRemoved(false);
    form.resetFields();
  };

  const handlePdfUploadRequest: NonNullable<UploadProps["customRequest"]> = async ({
    file,
    onProgress,
    onSuccess,
    onError,
  }) => {
    const uploadFile = file as File;
    const uploadId = ++uploadAttemptRef.current;

    try {
      setIsUploadingPdf(true);
      setUploadingFile({
        uid: (file as UploadFile).uid || "-uploading",
        name: uploadFile.name,
        status: "uploading",
        percent: 0,
      });

      const presigned = await getNotesUploadUrl({ fileName: uploadFile.name }).unwrap();

      if (uploadAttemptRef.current !== uploadId) {
        return;
      }

      if (!presigned?.uploadUrl) {
        throw new Error(
          "The server did not return an upload URL. Check the /notes/upload-url response.",
        );
      }

      const b2Response = await new Promise<{ fileId: string }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        activeUploadXhrRef.current = xhr;
        xhr.open("POST", presigned.uploadUrl);

        Object.entries(presigned.headers ?? {}).forEach(([key, value]) => {
          xhr.setRequestHeader(key, value);
        });

        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            const percent = Math.round((event.loaded / event.total) * 100);
            onProgress?.({ percent });
            setUploadingFile((prev) => (prev ? { ...prev, percent } : prev));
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
        xhr.onabort = () => reject(new DOMException("Upload aborted", "AbortError"));
        xhr.send(uploadFile);
      });

      if (uploadAttemptRef.current !== uploadId) {
        return;
      }

      setNotesUploadResult({
        notesFileId: b2Response.fileId,
        notesFileName: presigned.fileName,
      });
      setNotesFileRemoved(false);
      onSuccess?.(b2Response);
      message.success("PDF uploaded successfully.");
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      if (uploadAttemptRef.current !== uploadId) {
        return;
      }
      onError?.(error as Error);
      message.error(getErrorMessage(error, "Unable to upload PDF."));
    } finally {
      if (uploadAttemptRef.current === uploadId) {
        activeUploadXhrRef.current = null;
        setUploadingFile(null);
        setIsUploadingPdf(false);
      }
    }
  };

  const onSubmit = async (values: NotesFormValues) => {
    if (isUploadingPdf) {
      message.warning("Please wait for the PDF upload to finish.");
      return;
    }

    if (!effectiveNotesUpload || (!editingId && !notesUploadResult)) {
      message.error("Upload a PDF before saving.");
      return;
    }

    const trimmedDescription = values.description?.trim();
    const body: Partial<NotesItem> = {
      title: values.title.trim(),
      ...(trimmedDescription ? { description: trimmedDescription } : {}),
      ...(notesUploadResult
        ? {
            notesFileId: notesUploadResult.notesFileId,
            notesFileName: notesUploadResult.notesFileName,
          }
        : {}),
    };

    try {
      if (editingId) {
        await updateNotes({ id: editingId, body }).unwrap();
        message.success("Notes updated successfully.");
      } else {
        await createNotes(body).unwrap();
        message.success("Notes created successfully.");
      }

      resetModal();
      refetch();
    } catch (error: unknown) {
      message.error(getErrorMessage(error, "Unable to save notes."));
    }
  };

  const onToggleBlocked = async (record: NotesItem) => {
    const nextActive = record.isActive === false;

    try {
      setStatusUpdatingId(record.id);
      await updateNotes({ id: record.id, body: { isActive: nextActive } }).unwrap();
      message.success(`Notes ${nextActive ? "unblocked" : "blocked"} successfully.`);
      if (page > 1 && notes.length === 1) {
        setPage((prev) => Math.max(1, prev - 1));
      } else {
        refetch();
      }
    } catch (error: unknown) {
      message.error(getErrorMessage(error, "Unable to update notes status."));
    } finally {
      setStatusUpdatingId(null);
    }
  };

  const onDelete = async (record: NotesItem) => {
    try {
      setDeletingId(record.id);
      await permanentDeleteNotes(record.id).unwrap();
      message.success("Notes deleted successfully.");
      if (page > 1 && notes.length === 1) {
        setPage((prev) => Math.max(1, prev - 1));
      } else {
        refetch();
      }
    } catch (error: unknown) {
      message.error(getErrorMessage(error, "Unable to delete notes."));
    } finally {
      setDeletingId(null);
    }
  };

  const columns: ColumnsType<NotesItem> = [
    {
      title: "Title",
      key: "title",
      render: (_, record) => <Text strong>{record.title}</Text>,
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
      title: "File",
      key: "file",
      render: (_, record) =>
        record.notesUrl ? (
          <a href={record.notesUrl} target="_blank" rel="noopener noreferrer">
            <Button icon={<FileTextOutlined />} size="small">
              View PDF
            </Button>
          </a>
        ) : (
          <Text type="secondary">-</Text>
        ),
    },
    {
      title: "Action",
      key: "action",
      render: (_, record) => (
        <Space wrap>
          <Button icon={<LinkOutlined />} size="small" onClick={() => setLinkTopicNotes(record)}>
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
              title="Block these notes?"
              okText="Block"
              cancelText="Cancel"
              okButtonProps={{ danger: true, loading: statusUpdatingId === record.id }}
              onConfirm={() => onToggleBlocked(record)}
            >
              <Button icon={<StopOutlined />} size="small" color="danger" variant="filled" loading={statusUpdatingId === record.id}>
                Block
              </Button>
            </Popconfirm>
          ) : (
            <Popconfirm
              title="Unblock these notes?"
              okText="Unblock"
              cancelText="Cancel"
              okButtonProps={{ danger: true, loading: statusUpdatingId === record.id }}
              onConfirm={() => onToggleBlocked(record)}
            >
              <Button icon={<CheckCircleOutlined />} color="danger" variant="filled" loading={statusUpdatingId === record.id}>
                Unblock
              </Button>
            </Popconfirm>
          )}
          <Popconfirm
            title="Delete these notes?"
            description="This action cannot be undone."
            okText="Delete"
            cancelText="Cancel"
            okButtonProps={{ danger: true, loading: deletingId === record.id }}
            onConfirm={() => onDelete(record)}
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
        open={!!linkTopicNotes}
        kind="notes"
        entityId={linkTopicNotes?.id}
        entityLabel={linkTopicNotes?.title}
        onClose={() => setLinkTopicNotes(null)}
      />
      <Card style={{ borderRadius: 8 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, width: "100%" }}>
          <Space align="center" style={{ display: "flex", justifyContent: "space-between" }} wrap>
            <div>
              <Title level={4} style={{ margin: 0 }}>
                Notes Library
              </Title>
              <Text type="secondary">
                Upload PDF notes here, then link them to a Topic in Curriculum or to a Course.
              </Text>
            </div>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
              Add Notes
            </Button>
          </Space>

          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search notes by title"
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
            dataSource={notes}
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
          title={editingId ? "Edit Notes" : "Add Notes"}
          open={open}
          maskClosable={false}
          onCancel={resetModal}
          onOk={() => form.submit()}
          confirmLoading={isCreating || isUpdating || isLoadingNotesDetail}
          okButtonProps={{ disabled: isUploadingPdf }}
          centered
          destroyOnHidden
        >
          <Form form={form} layout="vertical" requiredMark={false} onFinish={onSubmit}>
            <Form.Item name="title" label="Title" rules={[{ required: true, message: "Title is required." }]}>
              <Input placeholder="Example: Quadratics Notes" />
            </Form.Item>

            <Form.Item name="description" label="Description">
              <Input.TextArea rows={3} placeholder="Optional description" />
            </Form.Item>

            <Form.Item label="PDF Notes (max 50 MB)" required>
              <Upload
                accept=".pdf,application/pdf"
                maxCount={1}
                beforeUpload={beforeUploadFile}
                customRequest={handlePdfUploadRequest}
                fileList={
                  uploadingFile
                    ? [uploadingFile]
                    : effectiveNotesUpload
                      ? [
                          {
                            uid: "-1",
                            name:
                              effectiveNotesUpload.notesFileName.split("/").pop() ||
                              effectiveNotesUpload.notesFileName,
                            status: "done",
                            ...(effectiveNotesUpload.notesUrl
                              ? { url: effectiveNotesUpload.notesUrl }
                              : {}),
                          },
                        ]
                      : []
                }
                onRemove={() => {
                  cancelActivePdfUpload();
                  setNotesUploadResult(null);
                  setNotesFileRemoved(true);
                }}
              >
                {!effectiveNotesUpload && !uploadingFile && (
                  <Button icon={<UploadOutlined />} size="small" loading={isUploadingPdf}>
                    {isUploadingPdf ? "Uploading..." : "Select PDF"}
                  </Button>
                )}
              </Upload>
            </Form.Item>
          </Form>
        </Modal>
      </Card>
    </>
  );
}
