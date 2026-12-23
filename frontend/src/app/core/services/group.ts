import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface GroupListItem {
  groupId: number;
  groupName: string;
  createdById: number;
  createdByName: string;
  memberCount: number;
  createdAt: string;
  lastMessageId?: number | null;
  lastMessage?: string | null;
  lastMessageTime?: string | null;
  lastMessageSenderId?: number | null;
  lastMessageSenderName?: string | null;
}

export interface GroupMemberItem {
  userId: number;
  name: string;
  email: string;
  online?: boolean;
  lastSeen?: string | null;
  role: 'ADMIN' | 'MEMBER';
  joinedAt?: string;
}

export interface GroupDetails {
  groupId: number;
  groupName: string;
  createdById: number;
  createdByName: string;
  createdAt: string;
  members: GroupMemberItem[];
}

export interface GroupMessageResponse {
  messageId: number;
  groupId: number;
  groupName?: string;
  senderId: number;
  senderName?: string;
  content: string;
  messageType?: 'TEXT' | 'FILE';
  createdAt?: string;
}

@Injectable({
  providedIn: 'root'
})
export class GroupService {
  private readonly apiUrl = `${environment.apiBaseUrl}/groups`;

  constructor(private http: HttpClient) {}

  getMyGroups(): Observable<GroupListItem[]> {
    return this.http.get<GroupListItem[]>(this.apiUrl);
  }

  createGroup(groupName: string, memberIds: number[]): Observable<GroupDetails> {
    return this.http.post<GroupDetails>(this.apiUrl, { groupName, memberIds });
  }

  getGroupDetails(groupId: number): Observable<GroupDetails> {
    return this.http.get<GroupDetails>(`${this.apiUrl}/${groupId}`);
  }

  addMembers(groupId: number, userIds: number[]): Observable<GroupDetails> {
    return this.http.post<GroupDetails>(`${this.apiUrl}/${groupId}/members`, { userIds });
  }

  removeMember(groupId: number, userId: number): Observable<GroupDetails> {
    return this.http.delete<GroupDetails>(`${this.apiUrl}/${groupId}/members/${userId}`);
  }

  getGroupMessages(groupId: number): Observable<GroupMessageResponse[]> {
    return this.http.get<GroupMessageResponse[]>(`${this.apiUrl}/${groupId}/messages`);
  }

  sendGroupMessage(groupId: number, content: string): Observable<GroupMessageResponse> {
    return this.http.post<GroupMessageResponse>(`${this.apiUrl}/${groupId}/messages`, { content });
  }
}
