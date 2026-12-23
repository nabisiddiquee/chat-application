import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';
import { Client, IMessage, StompSubscription } from '@stomp/stompjs';
import { environment } from '../../../environments/environment';

export interface UserStatusEvent {
  userId?: number;
  id?: number;
  name?: string;
  email?: string;
  online: boolean;
  lastSeen?: string | null;
}

export interface RealtimeMessageEvent {
  id: number;
  senderId: number;
  senderName?: string;
  senderEmail?: string;
  receiverId: number;
  receiverName?: string;
  receiverEmail?: string;
  content: string;
  sentAt?: string;
  createdAt?: string;
  read?: boolean;
  readStatus?: boolean;
  deliveredStatus?: boolean;

  messageType?: 'TEXT' | 'FILE';
  fileOriginalName?: string;
  fileStoredName?: string;
  fileContentType?: string;
  fileSize?: number;
}

export interface ReceiptEvent {
  type: 'READ' | 'DELIVERED';
  readerId: number;
}

export interface RealtimeChatEvent {
  userId?: number;
  id?: number;
  name?: string;
  email?: string;
  online?: boolean;
  lastSeen?: string | null;
  lastMessageId?: number | null;
  lastMessage?: string | null;
  lastMessageTime?: string | null;
  lastMessageSentByMe?: boolean;
  unreadCount?: number;
}

export interface TypingEvent {
  senderId?: number;
  senderName?: string;
  userId?: number;
  id?: number;
  name?: string;
  receiverId?: number;
  typing: boolean;
}

export interface GroupMessageEvent {
  messageId: number;
  groupId: number;
  groupName?: string;
  senderId: number;
  senderName?: string;
  content: string;
  messageType?: 'TEXT' | 'FILE';
  createdAt?: string;
}

export interface GroupTypingEvent {
  senderId: number;
  senderName?: string;
  groupId: number;
  typing: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class WebSocketService {
  private stompClient: Client | null = null;
  private connectedUserId: number | null = null;

  private messageSubscription: StompSubscription | null = null;
  private chatSubscription: StompSubscription | null = null;
  private typingSubscription: StompSubscription | null = null;
  private readReceiptSubscription: StompSubscription | null = null;
  private deliveryReceiptSubscription: StompSubscription | null = null;
  private groupSubscriptions = new Map<number, StompSubscription>();
  private groupTypingSubscriptions = new Map<number, StompSubscription>();
  private knownGroupIds = new Set<number>();

  private readonly statusSubject = new Subject<UserStatusEvent>();
  private readonly messageSubject = new Subject<RealtimeMessageEvent>();
  private readonly chatSubject = new Subject<RealtimeChatEvent>();
  private readonly typingSubject = new Subject<TypingEvent>();
  private readonly readReceiptSubject = new Subject<ReceiptEvent>();
  private readonly deliveryReceiptSubject = new Subject<ReceiptEvent>();
  private readonly groupMessageSubject = new Subject<GroupMessageEvent>();
  private readonly groupTypingSubject = new Subject<GroupTypingEvent>();

  statusUpdates$ = this.statusSubject.asObservable();
  messageUpdates$ = this.messageSubject.asObservable();
  chatUpdates$ = this.chatSubject.asObservable();
  typingUpdates$ = this.typingSubject.asObservable();
  readReceiptUpdates$ = this.readReceiptSubject.asObservable();
  deliveryReceiptUpdates$ = this.deliveryReceiptSubject.asObservable();
  groupMessageUpdates$ = this.groupMessageSubject.asObservable();
  groupTypingUpdates$ = this.groupTypingSubject.asObservable();

  async connect(userId: number): Promise<void> {
    if (this.stompClient?.active && this.connectedUserId === userId) {
      return;
    }

    this.disconnect();

    this.connectedUserId = userId;

    if (typeof window !== 'undefined') {
      (window as any).global = window;
      (globalThis as any).global = globalThis;
    }

    const sockJsModule = await import('sockjs-client');
    const SockJS = sockJsModule.default || sockJsModule;

    this.stompClient = new Client({
     webSocketFactory: () => new SockJS(environment.websocketUrl),

      connectHeaders: {
        userId: String(userId)
      },

      reconnectDelay: 5000,

      debug: () => {}
    });

    this.stompClient.onConnect = () => {
      console.log('WebSocket connected for user:', userId);

      this.stompClient?.subscribe('/topic/status', (message: IMessage) => {
        this.handleStatusMessage(message);
      });

      this.stompClient?.subscribe(`/topic/status/${userId}`, (message: IMessage) => {
        this.handleStatusMessage(message);
      });

      this.subscribeToMessages(userId);
      this.subscribeToChats(userId);
      this.subscribeToTyping(userId);
      this.subscribeToReadReceipts(userId);
      this.subscribeToDeliveryReceipts(userId);
      this.knownGroupIds.forEach((groupId) => this.subscribeToGroupTopic(groupId));
    };

    this.stompClient.onDisconnect = () => {
      console.log('WebSocket disconnected for user:', userId);
    };

    this.stompClient.onStompError = (frame) => {
      console.error('WebSocket STOMP error:', frame);
    };

    this.stompClient.onWebSocketError = (error) => {
      console.error('WebSocket error:', error);
    };

    this.stompClient.activate();
  }

  sendTyping(receiverId: number, typing: boolean): void {
  if (!this.stompClient?.connected) {
    console.warn('Typing event skipped because WebSocket is not connected');
    return;
  }

  if (!this.connectedUserId) {
    console.warn('Typing event skipped because connected user id is missing');
    return;
  }

  this.stompClient.publish({
    destination: '/app/typing',
    body: JSON.stringify({
      senderId: this.connectedUserId,
      receiverId,
      typing
    })
  });

  console.log('TYPING SENT:', {
    senderId: this.connectedUserId,
    receiverId,
    typing
  });
}

  sendGroupTyping(groupId: number, typing: boolean): void {
  if (!this.stompClient?.connected || !this.connectedUserId) {
    return;
  }

  this.stompClient.publish({
    destination: '/app/group-typing',
    body: JSON.stringify({
      senderId: this.connectedUserId,
      groupId,
      typing
    })
  });

  console.log('GROUP TYPING SENT:', {
    senderId: this.connectedUserId,
    groupId,
    typing
  });
}

  private subscribeToMessages(userId: number): void {
    if (!this.stompClient?.connected) {
      return;
    }

    this.messageSubscription?.unsubscribe();

    this.messageSubscription = this.stompClient.subscribe(
      `/topic/messages/${userId}`,
      (message: IMessage) => {
        this.handleMessageEvent(message);
      }
    );

    console.log('Subscribed to messages topic:', `/topic/messages/${userId}`);
  }

  private subscribeToChats(userId: number): void {
    if (!this.stompClient?.connected) {
      return;
    }

    this.chatSubscription?.unsubscribe();

    this.chatSubscription = this.stompClient.subscribe(
      `/topic/chats/${userId}`,
      (message: IMessage) => {
        this.handleChatEvent(message);
      }
    );

    console.log('Subscribed to chats topic:', `/topic/chats/${userId}`);
  }

  private subscribeToTyping(userId: number): void {
    if (!this.stompClient?.connected) {
      return;
    }

    this.typingSubscription?.unsubscribe();

    this.typingSubscription = this.stompClient.subscribe(
      `/topic/typing/${userId}`,
      (message: IMessage) => {
        this.handleTypingMessage(message);
      }
    );

    console.log('Subscribed to typing topic:', `/topic/typing/${userId}`);
  }

  private subscribeToReadReceipts(userId: number): void {
    if (!this.stompClient?.connected) {
      return;
    }

    this.readReceiptSubscription?.unsubscribe();

    this.readReceiptSubscription = this.stompClient.subscribe(
      `/topic/read-receipts/${userId}`,
      (message: IMessage) => {
        this.handleReadReceiptMessage(message);
      }
    );

    console.log('Subscribed to read receipts topic:', `/topic/read-receipts/${userId}`);
  }

  private subscribeToDeliveryReceipts(userId: number): void {
    if (!this.stompClient?.connected) {
      return;
    }

    this.deliveryReceiptSubscription?.unsubscribe();

    this.deliveryReceiptSubscription = this.stompClient.subscribe(
      `/topic/delivery-receipts/${userId}`,
      (message: IMessage) => {
        this.handleDeliveryReceiptMessage(message);
      }
    );

    console.log('Subscribed to delivery receipts topic:', `/topic/delivery-receipts/${userId}`);
  }

  subscribeToGroups(groupIds: number[]): void {
    groupIds.forEach((groupId) => this.knownGroupIds.add(groupId));

    if (this.stompClient?.connected) {
      groupIds.forEach((groupId) => this.subscribeToGroupTopic(groupId));
    }
  }

  private subscribeToGroupTopic(groupId: number): void {
    if (!this.stompClient?.connected) {
      return;
    }

    if (!this.groupSubscriptions.has(groupId)) {
      const subscription = this.stompClient.subscribe(
        `/topic/groups/${groupId}`,
        (message: IMessage) => {
          this.handleGroupMessage(message);
        }
      );

      this.groupSubscriptions.set(groupId, subscription);

      console.log('Subscribed to group topic:', `/topic/groups/${groupId}`);
    }

    if (!this.groupTypingSubscriptions.has(groupId)) {
      const typingSubscription = this.stompClient.subscribe(
        `/topic/group-typing/${groupId}`,
        (message: IMessage) => {
          this.handleGroupTypingMessage(message);
        }
      );

      this.groupTypingSubscriptions.set(groupId, typingSubscription);

      console.log('Subscribed to group typing topic:', `/topic/group-typing/${groupId}`);
    }
  }

  disconnect(): void {
    this.messageSubscription?.unsubscribe();
    this.chatSubscription?.unsubscribe();
    this.typingSubscription?.unsubscribe();
    this.readReceiptSubscription?.unsubscribe();
    this.deliveryReceiptSubscription?.unsubscribe();
    this.groupSubscriptions.forEach((subscription) => subscription.unsubscribe());
    this.groupTypingSubscriptions.forEach((subscription) => subscription.unsubscribe());

    this.messageSubscription = null;
    this.chatSubscription = null;
    this.typingSubscription = null;
    this.readReceiptSubscription = null;
    this.deliveryReceiptSubscription = null;
    this.groupSubscriptions.clear();
    this.groupTypingSubscriptions.clear();
    this.knownGroupIds.clear();

    if (this.stompClient) {
      this.stompClient.deactivate();
      this.stompClient = null;
      this.connectedUserId = null;
    }
  }

  private handleStatusMessage(message: IMessage): void {
    try {
      const data = JSON.parse(message.body) as UserStatusEvent;
      console.log('STATUS EVENT:', data);
      this.statusSubject.next(data);
    } catch (error) {
      console.error('Invalid status message:', error);
    }
  }

  private handleMessageEvent(message: IMessage): void {
    try {
      const data = JSON.parse(message.body) as RealtimeMessageEvent;
      console.log('REALTIME MESSAGE EVENT:', data);
      this.messageSubject.next(data);
    } catch (error) {
      console.error('Invalid realtime message:', error);
    }
  }

  private handleChatEvent(message: IMessage): void {
    try {
      const data = JSON.parse(message.body) as RealtimeChatEvent;
      console.log('REALTIME CHAT EVENT:', data);
      this.chatSubject.next(data);
    } catch (error) {
      console.error('Invalid realtime chat event:', error);
    }
  }

  private handleTypingMessage(message: IMessage): void {
    try {
      const data = JSON.parse(message.body) as TypingEvent;
      console.log('TYPING EVENT:', data);
      this.typingSubject.next(data);
    } catch (error) {
      console.error('Invalid typing event:', error);
    }
  }

  private handleReadReceiptMessage(message: IMessage): void {
    try {
      const data = JSON.parse(message.body) as ReceiptEvent;
      console.log('READ RECEIPT EVENT:', data);
      this.readReceiptSubject.next(data);
    } catch (error) {
      console.error('Invalid read receipt event:', error);
    }
  }

  private handleDeliveryReceiptMessage(message: IMessage): void {
    try {
      const data = JSON.parse(message.body) as ReceiptEvent;
      console.log('DELIVERY RECEIPT EVENT:', data);
      this.deliveryReceiptSubject.next(data);
    } catch (error) {
      console.error('Invalid delivery receipt event:', error);
    }
  }

  private handleGroupMessage(message: IMessage): void {
    try {
      const data = JSON.parse(message.body) as GroupMessageEvent;
      console.log('GROUP MESSAGE EVENT:', data);
      this.groupMessageSubject.next(data);
    } catch (error) {
      console.error('Invalid group message event:', error);
    }
  }

  private handleGroupTypingMessage(message: IMessage): void {
    try {
      const data = JSON.parse(message.body) as GroupTypingEvent;
      console.log('GROUP TYPING EVENT:', data);
      this.groupTypingSubject.next(data);
    } catch (error) {
      console.error('Invalid group typing event:', error);
    }
  }
}