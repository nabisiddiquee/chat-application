import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import Swal from 'sweetalert2';

import { Auth } from '../../core/services/auth';
import { ChatListItem, ChatService } from '../../core/services/chat';
import { CurrentUser, UserListItem, UserService } from '../../core/services/user';
import { MessageResponse, MessageService } from '../../core/services/message';
import {
  GroupDetails,
  GroupListItem,
  GroupMessageResponse as GroupMessageApiResponse,
  GroupService
} from '../../core/services/group';
import {
  GroupMessageEvent,
  GroupTypingEvent,
  ReceiptEvent,
  RealtimeChatEvent,
  RealtimeMessageEvent,
  TypingEvent,
  UserStatusEvent,
  WebSocketService
} from '../../core/services/websocket';

interface ChatPreview {
  id: number;
  name: string;
  email?: string;
  message: string;
  time: string;
  unread: number;
  online: boolean;
  type: 'user' | 'group';
  initials: string;
  lastSeen?: string | null;
  lastMessageId?: number | null;
  lastMessageSentByMe?: boolean;
  memberCount?: number;
}

interface ChatMessage {
  id: number;
  senderId: number;
  receiverId?: number;
  senderName?: string;
  content: string;
  time: string;
  sentByMe: boolean;
  read?: boolean;
  delivered?: boolean;
  messageType?: 'TEXT' | 'FILE';
  fileOriginalName?: string;
  fileStoredName?: string;
  fileContentType?: string;
  fileSize?: number;
}

@Component({
  selector: 'app-dashboard',
  imports: [CommonModule, FormsModule],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css'
})
export class Dashboard implements OnInit, OnDestroy {
  @ViewChild('messageContainer') messageContainer?: ElementRef<HTMLDivElement>;

  activeTab: 'chats' | 'groups' = 'chats';
  selectedChat: ChatPreview | null = null;
  searchText = '';

  currentUser: CurrentUser | null = null;
  loadingUser = false;
  loadingChats = false;
  loadingMessages = false;
  sendingMessage = false;
  private typingActive = false;

  newMessage = '';
  messages: ChatMessage[] = [];

  showEmojiPicker = false;
  selectedFiles: File[] = [];
  readonly maxFiles = 100;

  isTyping = false;
  typingUserName = '';

  emojis: string[] = [
    '😀', '😁', '😂', '🤣', '😊', '😍', '😘', '😎',
    '😢', '😭', '😡', '👍', '👎', '🙏', '👏', '🔥',
    '❤️', '💙', '✅', '❌', '🎉', '🚀', '💯', '⭐',
    '😇', '🤝', '🙌', '💪', '👀', '😅', '😋', '🤩'
  ];

  private statusSubscription?: Subscription;
  private messageSubscription?: Subscription;
  private chatSubscription?: Subscription;
  private typingSubscription?: Subscription;
  private readReceiptSubscription?: Subscription;
  private deliveryReceiptSubscription?: Subscription;
  private groupMessageSubscription?: Subscription;
  private groupTypingSubscription?: Subscription;

  private typingStopTimer?: ReturnType<typeof setTimeout>;
  private typingRepeatTimer?: ReturnType<typeof setInterval>;
  private receiverTypingClearTimer?: ReturnType<typeof setTimeout>;

  private onlineStatusMap = new Map<number, boolean>();
  private lastSeenMap = new Map<number, string | null>();

  chats: ChatPreview[] = [];
  groups: ChatPreview[] = [];

  loadingGroups = false;
  allUsers: UserListItem[] = [];

  showCreateGroupModal = false;
  creatingGroup = false;
  newGroupName = '';
  selectedMemberIds = new Set<number>();

  showGroupInfoModal = false;
  loadingGroupDetails = false;
  addingMembers = false;
  groupDetails: GroupDetails | null = null;

  constructor(
    public auth: Auth,
    private userService: UserService,
    private chatService: ChatService,
    private messageService: MessageService,
    private groupService: GroupService,
    private webSocketService: WebSocketService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.listenToStatusUpdates();
    this.listenToRealtimeMessages();
    this.listenToRealtimeChats();
    this.listenToTypingUpdates();
    this.listenToReadReceipts();
    this.listenToDeliveryReceipts();
    this.listenToGroupMessages();
    this.listenToGroupTypingUpdates();
    this.loadCurrentUser();
    this.loadChatList();
    this.loadGroupList();
  }

  ngOnDestroy(): void {
    this.statusSubscription?.unsubscribe();
    this.messageSubscription?.unsubscribe();
    this.chatSubscription?.unsubscribe();
    this.typingSubscription?.unsubscribe();
    this.readReceiptSubscription?.unsubscribe();
    this.deliveryReceiptSubscription?.unsubscribe();
    this.groupMessageSubscription?.unsubscribe();
    this.groupTypingSubscription?.unsubscribe();

    this.stopTypingSignal();

    if (this.receiverTypingClearTimer) {
      clearTimeout(this.receiverTypingClearTimer);
    }

    this.webSocketService.disconnect();
  }

  get currentList(): ChatPreview[] {
    const list = this.activeTab === 'chats' ? this.chats : this.groups;

    if (!this.searchText.trim()) {
      return list;
    }

    const keyword = this.searchText.toLowerCase();

    return list.filter((item) =>
      item.name.toLowerCase().includes(keyword) ||
      item.message.toLowerCase().includes(keyword) ||
      item.email?.toLowerCase().includes(keyword)
    );
  }

  get displayName(): string {
    return this.currentUser?.name || this.auth.getUserName();
  }

  get displayEmail(): string {
    return this.currentUser?.email || this.auth.getUserEmail();
  }

  get displayInitials(): string {
    return this.getInitials(this.displayName);
  }

  loadCurrentUser(): void {
    this.loadingUser = true;

    this.userService.getCurrentUser().subscribe({
      next: (user) => {
        this.currentUser = user;
        this.loadingUser = false;

        this.webSocketService.connect(user.id).then(() => {
          setTimeout(() => {
            this.loadChatList();
            this.loadGroupList();
          }, 700);
        }).catch((error) => {
          console.error('WebSocket connection failed:', error);
        });
      },
      error: (error) => {
        this.loadingUser = false;

        if (error.status === 401 || error.status === 403) {
          this.handleSessionExpired();
          return;
        }

        Swal.fire({
          icon: 'error',
          title: 'User Load Failed',
          text: 'Unable to load current user details.'
        });
      }
    });
  }

  loadChatList(): void {
    this.loadingChats = true;

    this.chatService.getChatList().subscribe({
      next: (items) => {
        this.chats = items.map((item) => this.mapChatItem(item));
        this.loadingChats = false;
      },
      error: (error) => {
        this.loadingChats = false;

        if (error.status === 401 || error.status === 403) {
          this.handleSessionExpired();
          return;
        }

        Swal.fire({
          icon: 'error',
          title: 'Chat List Failed',
          text: 'Unable to load chat list.'
        });
      }
    });
  }

  loadGroupList(onLoaded?: () => void): void {
    this.loadingGroups = true;

    this.groupService.getMyGroups().subscribe({
      next: (items) => {
        this.groups = items.map((item) => this.mapGroupItem(item));
        this.loadingGroups = false;

        this.webSocketService.subscribeToGroups(items.map((item) => item.groupId));

        if (onLoaded) {
          onLoaded();
        }
      },
      error: (error) => {
        this.loadingGroups = false;

        if (error.status === 401 || error.status === 403) {
          this.handleSessionExpired();
        }
      }
    });
  }

  private mapGroupItem(item: GroupListItem): ChatPreview {
    const previousUnread = this.groups.find((group) => group.id === item.groupId)?.unread || 0;
    const currentUserId = this.currentUserId();
    const sentByMe = item.lastMessageSenderId === currentUserId;

    return {
      id: item.groupId,
      name: item.groupName,
      message: this.buildLastGroupMessage(item, sentByMe),
      time: this.formatMessageTime(item.lastMessageTime || null),
      unread: previousUnread,
      online: true,
      type: 'group',
      initials: this.getInitials(item.groupName),
      lastMessageId: item.lastMessageId,
      lastMessageSentByMe: sentByMe,
      memberCount: item.memberCount
    };
  }

  private buildLastGroupMessage(item: GroupListItem, sentByMe: boolean): string {
    if (!item.lastMessage) {
      return 'No messages yet';
    }

    if (sentByMe) {
      return `You: ${item.lastMessage}`;
    }

    return `${item.lastMessageSenderName}: ${item.lastMessage}`;
  }

  private currentUserId(): number {
    return Number(this.currentUser?.id || this.auth.getUserId());
  }

  private listenToStatusUpdates(): void {
    this.statusSubscription = this.webSocketService.statusUpdates$.subscribe({
      next: (event) => {
        console.log('DASHBOARD STATUS EVENT:', event);
        this.applyStatusUpdate(event);
      }
    });
  }

  private listenToRealtimeMessages(): void {
    this.messageSubscription = this.webSocketService.messageUpdates$.subscribe({
      next: (event) => {
        console.log('DASHBOARD MESSAGE EVENT:', event);
        this.handleRealtimeMessage(event);
      }
    });
  }

  private listenToRealtimeChats(): void {
    this.chatSubscription = this.webSocketService.chatUpdates$.subscribe({
      next: (event) => {
        console.log('DASHBOARD CHAT EVENT:', event);
        this.handleRealtimeChat(event);
      }
    });
  }

  private listenToTypingUpdates(): void {
    this.typingSubscription = this.webSocketService.typingUpdates$.subscribe({
      next: (event) => {
        console.log('DASHBOARD TYPING EVENT:', event);
        this.handleTypingEvent(event);
      }
    });
  }

  private listenToReadReceipts(): void {
    this.readReceiptSubscription = this.webSocketService.readReceiptUpdates$.subscribe({
      next: (event) => {
        this.handleReceiptEvent(event, true);
      }
    });
  }

  private listenToDeliveryReceipts(): void {
    this.deliveryReceiptSubscription = this.webSocketService.deliveryReceiptUpdates$.subscribe({
      next: (event) => {
        this.handleReceiptEvent(event, false);
      }
    });
  }

  private listenToGroupMessages(): void {
    this.groupMessageSubscription = this.webSocketService.groupMessageUpdates$.subscribe({
      next: (event) => {
        this.handleRealtimeGroupMessage(event);
      }
    });
  }

  private listenToGroupTypingUpdates(): void {
    this.groupTypingSubscription = this.webSocketService.groupTypingUpdates$.subscribe({
      next: (event) => {
        this.handleGroupTypingEvent(event);
      }
    });
  }

  private handleGroupTypingEvent(event: GroupTypingEvent): void {
    if (!this.selectedChat || this.selectedChat.type !== 'group' || this.selectedChat.id !== event.groupId) {
      return;
    }

    const currentUserId = this.currentUserId();

    if (event.senderId === currentUserId) {
      return;
    }

    if (this.receiverTypingClearTimer) {
      clearTimeout(this.receiverTypingClearTimer);
    }

    if (event.typing) {
      this.isTyping = true;
      this.typingUserName = event.senderName || 'Someone';

      this.scrollMessagesToBottom();

      this.receiverTypingClearTimer = setTimeout(() => {
        this.isTyping = false;
        this.typingUserName = '';
      }, 2500);
    } else {
      this.isTyping = false;
      this.typingUserName = '';
    }
  }

  private handleRealtimeGroupMessage(event: GroupMessageEvent): void {
    const currentUserId = this.currentUserId();

    if (!currentUserId) {
      return;
    }

    const isSelectedGroupOpen =
      this.selectedChat?.type === 'group' &&
      this.selectedChat.id === event.groupId;

    const sentByMe = event.senderId === currentUserId;

    if (isSelectedGroupOpen) {
      const mapped = this.mapGroupMessage(event);
      const alreadyExists = this.messages.some((message) => message.id === mapped.id);

      if (!alreadyExists) {
        this.messages.push(mapped);
        this.scrollMessagesToBottom();
      }
    }

    const previewText = sentByMe ? `You: ${event.content}` : `${event.senderName}: ${event.content}`;

    let matched = false;

    this.groups = this.groups.map((group) => {
      if (group.id !== event.groupId) {
        return group;
      }

      matched = true;

      return {
        ...group,
        message: previewText,
        time: this.formatMessageTime(event.createdAt || ''),
        unread: sentByMe || isSelectedGroupOpen ? 0 : group.unread + 1,
        lastMessageId: event.messageId,
        lastMessageSentByMe: sentByMe
      };
    });

    if (isSelectedGroupOpen && this.selectedChat) {
      this.selectedChat = {
        ...this.selectedChat,
        message: previewText,
        time: this.formatMessageTime(event.createdAt || ''),
        unread: 0,
        lastMessageId: event.messageId,
        lastMessageSentByMe: sentByMe
      };
    }

    if (!matched) {
      this.loadGroupList();
    }
  }

  private handleReceiptEvent(event: ReceiptEvent, isRead: boolean): void {
    const readerId = Number(event.readerId);

    if (!readerId) {
      return;
    }

    if (this.selectedChat?.type === 'user' && this.selectedChat.id === readerId) {
      this.messages = this.messages.map((message) => {
        if (!message.sentByMe || message.receiverId !== readerId) {
          return message;
        }

        return {
          ...message,
          read: isRead ? true : message.read,
          delivered: true
        };
      });
    }
  }

  private handleTypingEvent(event: TypingEvent): void {
  if (!this.selectedChat || this.selectedChat.type !== 'user') {
    return;
  }

  const senderId =
    (event as any).senderId ||
    (event as any).userId ||
    (event as any).id;

  const senderName =
    (event as any).senderName ||
    (event as any).name ||
    this.selectedChat.name;

  const typing = Boolean((event as any).typing);

  console.log('TYPING MATCH CHECK:', {
    selectedChatId: this.selectedChat.id,
    senderId,
    senderName,
    typing,
    rawEvent: event
  });

  if (Number(this.selectedChat.id) !== Number(senderId)) {
    return;
  }

  this.isTyping = typing;
  this.typingUserName = senderName;

  if (this.receiverTypingClearTimer) {
    clearTimeout(this.receiverTypingClearTimer);
  }

  if (typing) {
    this.scrollMessagesToBottom();

    this.receiverTypingClearTimer = setTimeout(() => {
      this.isTyping = false;
      this.typingUserName = '';
    }, 2500);
  } else {
    this.isTyping = false;
    this.typingUserName = '';
  }
}

  onTyping(): void {
  if (!this.selectedChat || (this.selectedChat.type !== 'user' && this.selectedChat.type !== 'group')) {
    return;
  }

  if (!this.typingActive) {
    this.typingActive = true;
    this.sendTypingSignal(true);

    this.typingRepeatTimer = setInterval(() => {
      this.sendTypingSignal(true);
    }, 2500);
  }

  if (this.typingStopTimer) {
    clearTimeout(this.typingStopTimer);
  }

  this.typingStopTimer = setTimeout(() => {
    this.stopTypingSignal();
  }, 1600);
}

  private sendTypingSignal(typing: boolean): void {
  if (!this.selectedChat) {
    return;
  }

  if (this.selectedChat.type === 'user') {
    this.webSocketService.sendTyping(this.selectedChat.id, typing);
  } else if (this.selectedChat.type === 'group') {
    this.webSocketService.sendGroupTyping(this.selectedChat.id, typing);
  }
}

  private stopTypingSignal(sendFalseEvent = true): void {
  if (this.typingStopTimer) {
    clearTimeout(this.typingStopTimer);
    this.typingStopTimer = undefined;
  }

  if (this.typingRepeatTimer) {
    clearInterval(this.typingRepeatTimer);
    this.typingRepeatTimer = undefined;
  }

  if (this.typingActive && sendFalseEvent) {
    this.sendTypingSignal(false);
  }

  this.typingActive = false;
}

  private handleRealtimeChat(event: RealtimeChatEvent): void {
    const otherUserId = event.userId || event.id;

    setTimeout(() => {
      this.loadChatList();
    }, 300);

    if (
      otherUserId &&
      this.selectedChat?.type === 'user' &&
      this.selectedChat.id === otherUserId
    ) {
      setTimeout(() => {
        this.loadConversation(otherUserId);
        this.markMessagesAsRead(otherUserId);
      }, 400);
    }
  }

  private handleRealtimeMessage(event: RealtimeMessageEvent): void {
    const currentUserId = Number(this.currentUser?.id || this.auth.getUserId());

    if (!currentUserId) {
      return;
    }

    const otherUserId =
      event.senderId === currentUserId
        ? event.receiverId
        : event.senderId;

    const isSelectedChatOpen =
      this.selectedChat?.type === 'user' &&
      this.selectedChat.id === otherUserId;

    const realtimeMessage = this.mapRealtimeMessage(event);

    if (isSelectedChatOpen) {
      const alreadyExists = this.messages.some((message) => message.id === realtimeMessage.id);

      if (!alreadyExists) {
        this.messages.push(realtimeMessage);
        this.scrollMessagesToBottom();
      }

      if (event.senderId !== currentUserId) {
        this.markMessagesAsRead(event.senderId);
      }
    }

    this.updateChatPreviewAfterRealtime(event, otherUserId, isSelectedChatOpen);

    setTimeout(() => {
      this.loadChatList();
    }, 300);

    if (!this.chats.some((chat) => chat.id === otherUserId)) {
      setTimeout(() => {
        this.loadChatList();
      }, 500);
    }
  }

  private updateChatPreviewAfterRealtime(
    event: RealtimeMessageEvent,
    otherUserId: number,
    isSelectedChatOpen: boolean
  ): void {
    const currentUserId = Number(this.currentUser?.id || this.auth.getUserId());
    const sentByMe = event.senderId === currentUserId;

    const previewText =
      event.messageType === 'FILE'
        ? `Attachment: ${event.fileOriginalName || 'File'}`
        : event.content;

    this.chats = this.chats.map((chat) => {
      if (chat.id !== otherUserId) {
        return chat;
      }

      return {
        ...chat,
        message: sentByMe ? `You: ${previewText}` : previewText,
        time: this.formatMessageTime(event.sentAt || event.createdAt || ''),
        unread: sentByMe || isSelectedChatOpen ? 0 : chat.unread + 1,
        lastMessageId: event.id,
        lastMessageSentByMe: sentByMe
      };
    });

    if (this.selectedChat?.id === otherUserId && this.selectedChat.type === 'user') {
      this.selectedChat = {
        ...this.selectedChat,
        message: sentByMe ? `You: ${previewText}` : previewText,
        time: this.formatMessageTime(event.sentAt || event.createdAt || ''),
        unread: 0,
        lastMessageId: event.id,
        lastMessageSentByMe: sentByMe
      };
    }
  }

  private applyStatusUpdate(event: UserStatusEvent): void {
    const statusUserId = event.userId || event.id;

    if (!statusUserId) {
      return;
    }

    this.onlineStatusMap.set(statusUserId, event.online);
    this.lastSeenMap.set(statusUserId, event.lastSeen || null);

    let matched = false;

    this.chats = this.chats.map((chat) => {
      if (chat.id !== statusUserId) {
        return chat;
      }

      matched = true;

      return {
        ...chat,
        online: event.online,
        lastSeen: event.lastSeen || chat.lastSeen,
        message: event.online && (!chat.lastMessageId || chat.message === 'No messages yet')
          ? 'Online now'
          : chat.message
      };
    });

    if (this.selectedChat?.id === statusUserId && this.selectedChat.type === 'user') {
      this.selectedChat = {
        ...this.selectedChat,
        online: event.online,
        lastSeen: event.lastSeen || this.selectedChat.lastSeen
      };
    }

    if (!matched && this.activeTab === 'chats') {
      setTimeout(() => {
        this.loadChatList();
      }, 500);
    }
  }

  private mapChatItem(item: ChatListItem): ChatPreview {
    const savedOnlineStatus = this.onlineStatusMap.get(item.userId);
    const savedLastSeen = this.lastSeenMap.get(item.userId);

    const finalOnline =
      savedOnlineStatus !== undefined
        ? savedOnlineStatus
        : item.online;

    const finalLastSeen =
      savedLastSeen !== undefined
        ? savedLastSeen
        : item.lastSeen;

    return {
      id: item.userId,
      name: item.name,
      email: item.email,
      message: this.buildLastMessage(item, finalOnline),
      time: this.formatMessageTime(item.lastMessageTime),
      unread: item.unreadCount || 0,
      online: finalOnline,
      type: 'user',
      initials: this.getInitials(item.name),
      lastSeen: finalLastSeen,
      lastMessageId: item.lastMessageId,
      lastMessageSentByMe: item.lastMessageSentByMe
    };
  }

  private buildLastMessage(item: ChatListItem, onlineStatus: boolean): string {
    if (!item.lastMessage) {
      return onlineStatus ? 'Online now' : 'No messages yet';
    }

    if (item.lastMessageSentByMe) {
      return `You: ${item.lastMessage}`;
    }

    return item.lastMessage;
  }

  selectChat(chat: ChatPreview): void {
    this.stopTypingSignal();

    this.selectedChat = chat;
    this.messages = [];
    this.newMessage = '';
    this.selectedFiles = [];
    this.showEmojiPicker = false;
    this.isTyping = false;
    this.typingUserName = '';

    if (this.receiverTypingClearTimer) {
      clearTimeout(this.receiverTypingClearTimer);
    }

    if (chat.type === 'user') {
      this.loadConversation(chat.id);
      this.markMessagesAsRead(chat.id);
    } else if (chat.type === 'group') {
      this.loadGroupMessages(chat.id);
      this.resetGroupUnread(chat.id);
    }
  }

  loadGroupMessages(groupId: number): void {
    this.loadingMessages = true;

    this.groupService.getGroupMessages(groupId).subscribe({
      next: (messages) => {
        this.messages = messages.map((message) => this.mapGroupMessage(message));
        this.loadingMessages = false;

        this.scrollMessagesToBottom();
      },
      error: (error) => {
        this.loadingMessages = false;

        if (error.status === 401 || error.status === 403) {
          this.handleSessionExpired();
          return;
        }

        Swal.fire({
          icon: 'error',
          title: 'Messages Failed',
          text: 'Unable to load group messages.'
        });
      }
    });
  }

  private resetGroupUnread(groupId: number): void {
    this.groups = this.groups.map((group) =>
      group.id === groupId ? { ...group, unread: 0 } : group
    );
  }

  private mapGroupMessage(message: GroupMessageApiResponse | GroupMessageEvent): ChatMessage {
    const currentUserId = this.currentUserId();

    return {
      id: message.messageId,
      senderId: message.senderId,
      senderName: message.senderName,
      content: message.content,
      time: this.formatMessageTime(message.createdAt || ''),
      sentByMe: message.senderId === currentUserId,
      messageType: message.messageType || 'TEXT'
    };
  }

  loadConversation(receiverId: number): void {
    this.loadingMessages = true;

    this.messageService.getConversation(receiverId).subscribe({
      next: (messages) => {
        this.messages = messages.map((message) => this.mapMessage(message));
        this.loadingMessages = false;

        this.scrollMessagesToBottom();
      },
      error: (error) => {
        this.loadingMessages = false;

        if (error.status === 401 || error.status === 403) {
          this.handleSessionExpired();
          return;
        }

        Swal.fire({
          icon: 'error',
          title: 'Messages Failed',
          text: 'Unable to load conversation.'
        });
      }
    });
  }

  sendMessage(): void {
    const content = this.newMessage.trim();
    const hasFiles = this.selectedFiles.length > 0;

    if (!this.selectedChat || (this.selectedChat.type !== 'user' && this.selectedChat.type !== 'group')) {
      return;
    }

    if (this.selectedChat.type === 'group') {
      if (!content) {
        return;
      }

      if (!this.isOnline()) {
        Swal.fire({
          icon: 'error',
          title: 'No Internet Connection',
          text: 'Please check your internet connection and try again.'
        });
        return;
      }

      this.sendingMessage = true;
      this.sendGroupMessage(this.selectedChat.id, content);
      return;
    }

    if (!content && !hasFiles) {
      return;
    }

    if (!this.isOnline()) {
      Swal.fire({
        icon: 'error',
        title: 'No Internet Connection',
        text: 'Please check your internet connection and try again.'
      });
      return;
    }

    this.sendingMessage = true;

    if (hasFiles) {
      this.sendFileMessages(this.selectedChat.id, this.selectedFiles, content);
      return;
    }

    this.messageService.sendMessage({
      receiverId: this.selectedChat.id,
      content
    }).subscribe({
      next: (message) => this.handleMessageSent(message, content),
      error: (error) => this.handleMessageSendError(error)
    });
  }

  private sendGroupMessage(groupId: number, content: string): void {
    this.groupService.sendGroupMessage(groupId, content).subscribe({
      next: (message) => {
        this.sendingMessage = false;
        this.newMessage = '';
        this.showEmojiPicker = false;

        const mapped = this.mapGroupMessage(message);
        const alreadyExists = this.messages.some((item) => item.id === mapped.id);

        if (!alreadyExists) {
          this.messages.push(mapped);
        }

        const previewText = `You: ${content}`;

        this.groups = this.groups.map((group) =>
          group.id === groupId
            ? {
              ...group,
              message: previewText,
              time: 'Now',
              unread: 0,
              lastMessageId: message.messageId,
              lastMessageSentByMe: true
            }
            : group
        );

        if (this.selectedChat?.id === groupId && this.selectedChat.type === 'group') {
          this.selectedChat = {
            ...this.selectedChat,
            message: previewText,
            time: 'Now',
            unread: 0,
            lastMessageSentByMe: true
          };
        }

        this.scrollMessagesToBottom();
      },
      error: (error) => this.handleMessageSendError(error)
    });
  }

  private sendFileMessages(receiverId: number, files: File[], content: string): void {
    this.messageService.sendFileMessages(receiverId, files, content).subscribe({
      next: (messages) => {
        messages.forEach((message) => this.handleMessageSent(message, content, false));

        this.sendingMessage = false;
        this.newMessage = '';
        this.selectedFiles = [];
        this.showEmojiPicker = false;

        this.scrollMessagesToBottom();

        setTimeout(() => {
          this.loadChatList();
        }, 400);
      },
      error: (error) => this.handleMessageSendError(error)
    });
  }

  private handleMessageSent(message: MessageResponse, content: string, resetState = true): void {
    this.stopTypingSignal();

    const mappedMessage = this.mapMessage(message);
    const alreadyExists = this.messages.some((item) => item.id === mappedMessage.id);

    if (!alreadyExists) {
      this.messages.push(mappedMessage);
    }

    const previewText =
      mappedMessage.messageType === 'FILE'
        ? `Attachment: ${mappedMessage.fileOriginalName || 'File'}`
        : content;

    this.updateChatPreviewAfterSend(this.selectedChat!.id, previewText);

    if (resetState) {
      this.sendingMessage = false;
      this.newMessage = '';
      this.selectedFiles = [];
      this.showEmojiPicker = false;

      this.scrollMessagesToBottom();

      setTimeout(() => {
        this.loadChatList();
      }, 400);
    }
  }

  private handleMessageSendError(error: any): void {
    this.sendingMessage = false;

    if (error.status === 401 || error.status === 403) {
      this.handleSessionExpired();
      return;
    }

    Swal.fire({
      icon: 'error',
      title: 'Message Failed',
      text: 'Unable to send message.'
    });
  }

  onMessageEnter(event: Event): void {
    const keyboardEvent = event as KeyboardEvent;

    if (!keyboardEvent.shiftKey) {
      keyboardEvent.preventDefault();
      this.sendMessage();
    }
  }

  toggleEmojiPicker(): void {
    this.showEmojiPicker = !this.showEmojiPicker;
  }

  addEmoji(emoji: string): void {
    this.newMessage = `${this.newMessage}${emoji}`;
    this.showEmojiPicker = false;
  }

  triggerFileInput(fileInput: HTMLInputElement): void {
    fileInput.click();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;

    if (!input.files || input.files.length === 0) {
      return;
    }

    const incoming = Array.from(input.files);
    const combined = [...this.selectedFiles, ...incoming];

    if (combined.length > this.maxFiles) {
      Swal.fire({
        icon: 'warning',
        title: 'Too Many Files',
        text: `You can send a maximum of ${this.maxFiles} files at once.`
      });

      this.selectedFiles = combined.slice(0, this.maxFiles);
    } else {
      this.selectedFiles = combined;
    }

    input.value = '';
  }

  removeSelectedFile(index: number): void {
    this.selectedFiles = this.selectedFiles.filter((_, i) => i !== index);
  }

  clearSelectedFile(): void {
    this.selectedFiles = [];
  }

  private markMessagesAsRead(senderId: number): void {
    this.messageService.markMessagesAsRead(senderId).subscribe({
      next: () => {
        this.chats = this.chats.map((chat) => {
          if (chat.id !== senderId) {
            return chat;
          }

          return {
            ...chat,
            unread: 0
          };
        });
      },
      error: () => {}
    });
  }

  private mapMessage(message: MessageResponse): ChatMessage {
    const currentUserId = Number(this.currentUser?.id || this.auth.getUserId());

    const createdTime =
      message.sentAt ||
      message.createdAt ||
      '';

    return {
      id: message.id,
      senderId: message.senderId,
      receiverId: message.receiverId,
      content: message.content,
      time: this.formatMessageTime(createdTime),
      sentByMe: message.senderId === currentUserId,
      read: message.read || message.readStatus,
      delivered: message.deliveredStatus,
      messageType: message.messageType || 'TEXT',
      fileOriginalName: message.fileOriginalName,
      fileStoredName: message.fileStoredName,
      fileContentType: message.fileContentType,
      fileSize: message.fileSize
    };
  }

  private mapRealtimeMessage(message: RealtimeMessageEvent): ChatMessage {
    const currentUserId = Number(this.currentUser?.id || this.auth.getUserId());

    const createdTime =
      message.sentAt ||
      message.createdAt ||
      '';

    return {
      id: message.id,
      senderId: message.senderId,
      receiverId: message.receiverId,
      content: message.content,
      time: this.formatMessageTime(createdTime),
      sentByMe: message.senderId === currentUserId,
      read: message.read || message.readStatus,
      delivered: message.deliveredStatus,
      messageType: message.messageType || 'TEXT',
      fileOriginalName: message.fileOriginalName,
      fileStoredName: message.fileStoredName,
      fileContentType: message.fileContentType,
      fileSize: message.fileSize
    };
  }

  private updateChatPreviewAfterSend(receiverId: number, content: string): void {
    this.chats = this.chats.map((chat) => {
      if (chat.id !== receiverId) {
        return chat;
      }

      return {
        ...chat,
        message: `You: ${content}`,
        time: 'Now',
        unread: 0,
        lastMessageSentByMe: true
      };
    });

    if (this.selectedChat?.id === receiverId) {
      this.selectedChat = {
        ...this.selectedChat,
        message: `You: ${content}`,
        time: 'Now',
        unread: 0,
        lastMessageSentByMe: true
      };
    }
  }

  viewFile(message: ChatMessage): void {
    if (!message.fileStoredName) {
      return;
    }

    this.messageService.viewFile(message.fileStoredName).subscribe({
      next: (blob) => {
        const fileUrl = URL.createObjectURL(blob);
        window.open(fileUrl, '_blank');

        setTimeout(() => {
          URL.revokeObjectURL(fileUrl);
        }, 5000);
      },
      error: () => {
        Swal.fire({
          icon: 'error',
          title: 'File View Failed',
          text: 'Unable to open file.'
        });
      }
    });
  }

  downloadFile(message: ChatMessage): void {
    if (!message.fileStoredName) {
      return;
    }

    this.messageService.downloadFile(message.fileStoredName).subscribe({
      next: (blob) => {
        const fileUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');

        anchor.href = fileUrl;
        anchor.download = message.fileOriginalName || 'download';
        anchor.click();

        URL.revokeObjectURL(fileUrl);
      },
      error: () => {
        Swal.fire({
          icon: 'error',
          title: 'Download Failed',
          text: 'Unable to download file.'
        });
      }
    });
  }

  formatFileSize(size?: number): string {
    if (!size) {
      return '';
    }

    if (size < 1024) {
      return `${size} B`;
    }

    if (size < 1024 * 1024) {
      return `${(size / 1024).toFixed(1)} KB`;
    }

    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }

  private isOnline(): boolean {
    return typeof navigator === 'undefined' || navigator.onLine;
  }

  private scrollMessagesToBottom(): void {
    setTimeout(() => {
      if (!this.messageContainer?.nativeElement) {
        return;
      }

      const element = this.messageContainer.nativeElement;
      element.scrollTop = element.scrollHeight;
    }, 100);
  }

  private formatMessageTime(value: string | null): string {
    if (!value) {
      return '';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return '';
    }

    const now = new Date();

    const isToday =
      date.getDate() === now.getDate() &&
      date.getMonth() === now.getMonth() &&
      date.getFullYear() === now.getFullYear();

    const yesterday = new Date();
    yesterday.setDate(now.getDate() - 1);

    const isYesterday =
      date.getDate() === yesterday.getDate() &&
      date.getMonth() === yesterday.getMonth() &&
      date.getFullYear() === yesterday.getFullYear();

    if (isToday) {
      return date.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit'
      });
    }

    if (isYesterday) {
      return 'Yesterday';
    }

    return date.toLocaleDateString([], {
      day: '2-digit',
      month: 'short'
    });
  }

  private getInitials(name: string): string {
    if (!name || !name.trim()) {
      return 'CU';
    }

    const parts = name.trim().split(' ').filter(Boolean);

    if (parts.length === 1) {
      return parts[0].substring(0, 2).toUpperCase();
    }

    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }

  private handleSessionExpired(): void {
    this.auth.logout();

    Swal.fire({
      icon: 'warning',
      title: 'Session Expired',
      text: 'Please login again.',
      timer: 1600,
      showConfirmButton: false
    });

    setTimeout(() => {
      this.router.navigate(['/login']);
    }, 1600);
  }

  selectTab(tab: 'chats' | 'groups'): void {
    this.stopTypingSignal();

    this.activeTab = tab;
    this.selectedChat = null;
    this.searchText = '';
    this.messages = [];
    this.newMessage = '';
    this.selectedFiles = [];
    this.showEmojiPicker = false;
    this.isTyping = false;
    this.typingUserName = '';

    if (this.receiverTypingClearTimer) {
      clearTimeout(this.receiverTypingClearTimer);
    }

    if (tab === 'chats') {
      this.loadChatList();
    }

    if (tab === 'groups') {
      this.loadGroupList();
    }
  }

  onSearch(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.searchText = input.value;
  }

  logout(): void {
    this.webSocketService.disconnect();
    this.auth.logout();
    this.router.navigate(['/login']);
  }

  get isCurrentUserGroupAdmin(): boolean {
    if (!this.groupDetails || !this.currentUser) {
      return false;
    }

    const me = this.groupDetails.members.find((member) => member.userId === this.currentUser!.id);
    return me?.role === 'ADMIN';
  }

  get usersNotInGroup(): UserListItem[] {
    if (!this.groupDetails) {
      return this.allUsers;
    }

    const memberIds = new Set(this.groupDetails.members.map((member) => member.userId));
    return this.allUsers.filter((user) => !memberIds.has(user.id));
  }

  onHeaderMenuClick(): void {
    if (this.selectedChat?.type === 'group') {
      this.openGroupInfoModal();
    }
  }

  private loadAllUsers(): void {
    this.userService.getAllUsers().subscribe({
      next: (users) => {
        this.allUsers = users;
      },
      error: () => {}
    });
  }

  isMemberSelected(userId: number): boolean {
    return this.selectedMemberIds.has(userId);
  }

  toggleMemberSelection(userId: number): void {
    if (this.selectedMemberIds.has(userId)) {
      this.selectedMemberIds.delete(userId);
    } else {
      this.selectedMemberIds.add(userId);
    }
  }

  openCreateGroupModal(): void {
    this.newGroupName = '';
    this.selectedMemberIds = new Set<number>();
    this.showCreateGroupModal = true;

    if (this.allUsers.length === 0) {
      this.loadAllUsers();
    }
  }

  closeCreateGroupModal(): void {
    this.showCreateGroupModal = false;
  }

  submitCreateGroup(): void {
    const groupName = this.newGroupName.trim();

    if (!groupName || this.creatingGroup) {
      return;
    }

    this.creatingGroup = true;

    this.groupService.createGroup(groupName, Array.from(this.selectedMemberIds)).subscribe({
      next: (details) => {
        this.creatingGroup = false;
        this.showCreateGroupModal = false;

        this.loadGroupList(() => {
          const created = this.groups.find((group) => group.id === details.groupId);

          if (created) {
            this.selectChat(created);
          }
        });
      },
      error: () => {
        this.creatingGroup = false;

        Swal.fire({
          icon: 'error',
          title: 'Create Group Failed',
          text: 'Unable to create the group.'
        });
      }
    });
  }

  openGroupInfoModal(): void {
    if (!this.selectedChat || this.selectedChat.type !== 'group') {
      return;
    }

    this.selectedMemberIds = new Set<number>();
    this.showGroupInfoModal = true;
    this.loadGroupDetails(this.selectedChat.id);

    if (this.allUsers.length === 0) {
      this.loadAllUsers();
    }
  }

  closeGroupInfoModal(): void {
    this.showGroupInfoModal = false;
    this.groupDetails = null;
  }

  private loadGroupDetails(groupId: number): void {
    this.loadingGroupDetails = true;

    this.groupService.getGroupDetails(groupId).subscribe({
      next: (details) => {
        this.groupDetails = details;
        this.loadingGroupDetails = false;
      },
      error: () => {
        this.loadingGroupDetails = false;

        Swal.fire({
          icon: 'error',
          title: 'Group Info Failed',
          text: 'Unable to load group details.'
        });
      }
    });
  }

  removeMember(userId: number): void {
    if (!this.groupDetails) {
      return;
    }

    this.groupService.removeMember(this.groupDetails.groupId, userId).subscribe({
      next: (details) => {
        this.groupDetails = details;
        this.loadGroupList();
      },
      error: () => {
        Swal.fire({
          icon: 'error',
          title: 'Remove Member Failed',
          text: 'Unable to remove this member.'
        });
      }
    });
  }

  submitAddMembers(): void {
    if (!this.groupDetails || this.selectedMemberIds.size === 0 || this.addingMembers) {
      return;
    }

    this.addingMembers = true;

    this.groupService.addMembers(this.groupDetails.groupId, Array.from(this.selectedMemberIds)).subscribe({
      next: (details) => {
        this.addingMembers = false;
        this.groupDetails = details;
        this.selectedMemberIds = new Set<number>();
        this.loadGroupList();
      },
      error: () => {
        this.addingMembers = false;

        Swal.fire({
          icon: 'error',
          title: 'Add Member Failed',
          text: 'Unable to add the selected members.'
        });
      }
    });
  }
}