package com.mdnabi.chat_application.dto;

import lombok.Data;

@Data
public class GroupTypingRequest {

    private Long senderId;
    private Long groupId;
    private Boolean typing;
}
