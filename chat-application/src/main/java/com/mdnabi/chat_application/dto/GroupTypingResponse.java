package com.mdnabi.chat_application.dto;

import lombok.*;

import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class GroupTypingResponse {

    private Long senderId;
    private String senderName;

    private Long groupId;
    private Boolean typing;

    private LocalDateTime timestamp;
}
