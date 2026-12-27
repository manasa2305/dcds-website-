# Payments

The portal **records that someone paid; it doesn't take money**. Participants pay with the details an admin entered, and send the receipt.
An admin compares it with the account and decides. There is no payment gateway, and the site never invents payment details: until an admin
enters them, the page says the organisers haven't said how to pay.

```mermaid
sequenceDiagram
  participant P as Participant
  participant S as Server
  participant D as Database and storage
  participant A as Admin
  A->>S: imports participants, or sets the fee
  S->>D: payment PENDING, with the amount
  P->>S: uploads the receipt
  S->>S: checks the file itself
  S->>D: private file, then submission PENDING
  A->>S: opens it
  S-->>A: link that works for 60 seconds
  alt matches
    A->>D: approve
    D-->>P: notification, QR code on the ticket
  else doesn't
    A->>D: reject, with a reason
    D-->>P: notification with the reason
    P->>S: sends a new receipt
  end
```

## Status

| `payment_status` | Meaning | Registration |
| --- | --- | --- |
| `NOT_REQUIRED` | The event is free | `CONFIRMED` |
| `PENDING` | No receipt yet, or one is waiting for a decision | `CONFIRMED`, without a QR code |
| `REJECTED` | The last receipt was refused | `CONFIRMED`, without a QR code |
| `APPROVED` | An admin approved it | `CONFIRMED` |

Registrations made while the portal took them are `PENDING` until paid, as before, and can't check in.

Each receipt has its own status, and `SUPERSEDED` means the participant replaced it before anyone decided. **No receipt is ever overwritten or deleted.**
Who decided, when and why is on the receipt and in the activity log.

## Rules

| Rule | Why |
| --- | --- |
| A new fee applies to everyone imported who hasn't sent a receipt | Organisers can import first and set it later. Whoever sent one keeps the amount it was for |
| Organisers can still check in someone who hasn't paid, by name | They may have paid another way. The door is the organisers' decision |
| One receipt at a time is waiting or approved | The database enforces it, so two admins or two uploads at once can't conflict |
| The deadline stops only a first receipt | Someone who was rejected can still correct it |
| At most ten receipts for a registration | Nobody can fill the storage |
| An approval can't be undone here | Cancel the registration instead. A refund happens outside the site |
| A registration with a receipt can't be deleted, only cancelled | Records of money stay |

## Files

- JPG, PNG or PDF, up to 4 MB. The server looks at the **contents**, so a renamed file is refused.
- Kept in the private bucket `payment-receipts` at `account/registration/random-name.ext`. The original name is stored as text and never used as a path.
- Only the server can add files, after checking them. There is no policy that lets a browser upload, change or delete.
- The owner and admins get a link that works for 60 seconds. Staff can't see payments.
- The page asks people never to enter a PIN, password or card number. The only text stored is the transaction reference.

**When a file is stored but recording it fails**, the server deletes the file again. If that fails too, it stays in the private bucket and nothing refers to it.
